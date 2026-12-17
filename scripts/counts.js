// Prints "<collection> <document count>" for every collection of the current database, sorted by name.
// Used by backup.bat and restore.bat to prove a restore has the same numbers as the dump.
db.getCollectionNames()
  .filter((name) => !name.startsWith("system."))
  .sort()
  .forEach((name) => print(name + " " + db.getCollection(name).countDocuments({})));
