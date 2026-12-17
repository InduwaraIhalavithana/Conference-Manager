# Backup and restore

What to keep safe, how to back it up, and how to prove a backup can be restored. Everything here runs on this
computer; scheduling a backup and alerting about a missed one are not part of ConferenceHub (a go-live item).

**Two things hold the data:**

| What | Where | In the database dump? |
| --- | --- | --- |
| Conferences, accounts, registrations, questions, check-ins, messages, logs | MongoDB database `conferencehub` (container `cm3-mongo`) | yes |
| Uploaded images (covers, speaker photos, avatars) | the folder `api/uploads/` | **no**: copied separately |

Redis holds only rate limits, short-lived caches, live-update messages and queued jobs. It is not backed up: after a loss it refills itself (an email still waiting in the queue would be lost).
Passwords are stored as hashes, so a backup holds hashes: keep the `backups/` folder private (it is git-ignored).

## Back up

```powershell
scripts\backup.bat before-update
```

Docker Desktop must be running. The label (`before-update`) is part of the file names. Double-clicking the file
(no label) uses the label `manual`, backs up the live database and waits for a key at the end. It reads the database and changes nothing in
it. It writes three things into `backups/`:

- `conferencehub_<date>_<label>.archive.gz`: the database (`mongodump`, compressed)
- `conferencehub_<date>_<label>.counts.txt`: how many documents each collection had at that moment
- `conferencehub_<date>_<label>.uploads/`: a copy of `api/uploads/`

Keep the three together. A different container or database: `scripts\backup.bat <label> <container> <database>`.

## Restore, and prove it worked

Try a restore into a **test database** first. This never touches the live data:

```powershell
scripts\restore.bat backups\conferencehub_2026-12-17_before-update.archive.gz cm_restore_check
```

It restores into the database `cm_restore_check` (created if missing; collections already there are replaced), counts the
documents of every collection and compares them with the `.counts.txt` made at backup time. It ends with
"Every collection has the same number of documents" or lists both sets of counts and exits with an error.
Drop the test database afterwards:

```powershell
docker exec cm3-mongo mongosh --quiet --eval "db.getSiblingDB('cm_restore_check').dropDatabase()"
```

**To bring the live database back** (after a loss or a bad change): stop the app (`stop-services.bat /keepdb`), then
add the word `LIVE` as the fifth argument. The script refuses the live database name without it:

```powershell
scripts\restore.bat backups\conferencehub_2026-12-17_before-update.archive.gz conferencehub cm3-mongo conferencehub LIVE
```

Then copy the images back if they were lost too: the contents of `conferencehub_<date>_<label>.uploads\` into
`api\uploads\`. Start the app again. A backup made from another database name needs that name as the fourth argument.

## When an index definition changes

The models declare the database indexes, and the API and worker create them on start. If a later version changes how
an index is defined (for example the weights of the search index `conference_text`), MongoDB refuses to create the
new one next to the old one. The API and worker then drop **only that one old index, by its name**, let the declared
one be created in its place and write a warning (`index_definition_changed`). The API and the worker start together
and may both do this; the one that finds the index already gone carries on. Nothing else is dropped, so an index you
made by hand, and the index MongoDB keeps on the check-in collection itself, stay. To do it on purpose, or to see what
changed:

```powershell
cd api
uv run python -m scripts.migrate_indexes
```

It prints the database it works on, then one line per change (`conferences: replaced conference_text`,
`...: created <name>`), or "Nothing to change". An unchanged index is not touched or rebuilt.

## What was tried

| When | What | Result |
| --- | --- | --- |
| 2026-12-17 (audit) | The 2026-12-14 archive and a fresh dump of the live database (13 conferences), restored by hand into scratch databases | 9,629 documents restored with 0 failures; counts matched for all 13 collections |
| 2026-12-17 (phase 6) | `scripts\backup.bat`, then `scripts\restore.bat` into a second database, on a scratch MongoDB holding sample conferences, accounts and 38 registrations after an end-to-end test run, plus 3 check-in events (the time-series collection) | 13 collections restored, every count equal (37 conferences, 38 registrations, 3 check-ins, 96 activity rows...); the check-in collection is still time-series; refused the live name without `LIVE`; reported a wrong count when `.counts.txt` was changed on purpose |

Not tried: restoring over the live database with `LIVE`, double-clicking `backup.bat` (it would back up the live
database; the scripts were run from a command window with the scratch container named), and a backup of a database with
hundreds of thousands of registrations through these scripts (the earlier 283k-registration copy was restored by hand).
