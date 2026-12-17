@echo off
REM Restores a backup made by scripts\backup.bat into a database of your choice and compares the counts.
REM   scripts\restore.bat <archive.gz> <target database> [container] [database the backup was made from]
REM Defaults: container cm3-mongo, source database conferencehub.
REM The target must NOT be the live database "conferencehub" unless you add the word LIVE as the fifth argument:
REM   scripts\restore.bat backups\x.archive.gz conferencehub cm3-mongo conferencehub LIVE
REM Restoring replaces the collections that are in the archive, in the target database only.
REM To try a backup safely, use a name like cm_restore_check. See docs\backup.md.
setlocal
set "ARCHIVE=%~1"
if defined ARCHIVE set "ARCHIVE=%ARCHIVE:/=\%"
set "TARGET=%~2"
set "CONTAINER=%~3"
if "%CONTAINER%"=="" set "CONTAINER=cm3-mongo"
set "SOURCE=%~4"
if "%SOURCE%"=="" set "SOURCE=conferencehub"

if "%ARCHIVE%"=="" goto :usage
if "%TARGET%"=="" goto :usage
if not exist "%ARCHIVE%" ( echo  [!] %ARCHIVE% not found. & goto :fail )
if /i "%TARGET%"=="conferencehub" if /i not "%~5"=="LIVE" (
    echo  [!] "%TARGET%" is the live database. Restore into a test name first, or add LIVE as the fifth argument.
    goto :fail
)
set "COUNTS=%ARCHIVE:.archive.gz=.counts.txt%"
if not exist "%COUNTS%" ( echo  [!] %COUNTS% not found: keep it next to the archive. & goto :fail )

where docker >nul 2>&1 || set "PATH=%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin;%PATH%"
where docker >nul 2>&1 || ( echo  [!] Docker was not found. Start Docker Desktop first. & goto :fail )

echo.
echo  Restoring %ARCHIVE%
echo  Into database "%TARGET%" of container "%CONTAINER%" (collections in the archive are replaced there)
echo.

docker cp "%ARCHIVE%" %CONTAINER%:/tmp/cm-restore.archive.gz >nul || goto :fail
docker exec %CONTAINER% mongorestore --quiet --drop --gzip --archive=/tmp/cm-restore.archive.gz --nsFrom "%SOURCE%.*" --nsTo "%TARGET%.*" || goto :fail
docker exec %CONTAINER% rm -f /tmp/cm-restore.archive.gz

docker cp "%~dp0counts.js" %CONTAINER%:/tmp/cm-counts.js >nul || goto :fail
docker exec %CONTAINER% mongosh --quiet "mongodb://localhost:27017/%TARGET%" --file /tmp/cm-counts.js > "%TEMP%\cm-restore-counts.txt" || goto :fail
docker exec %CONTAINER% rm -f /tmp/cm-counts.js

fc "%COUNTS%" "%TEMP%\cm-restore-counts.txt" >nul
if errorlevel 1 (
    echo  [!] The restored counts DIFFER from the backup:
    echo      backup:                       restored:
    type "%COUNTS%"
    echo      ----
    type "%TEMP%\cm-restore-counts.txt"
    goto :fail
)
echo  Restored. Every collection has the same number of documents as when the backup was made:
type "%TEMP%\cm-restore-counts.txt"
echo.
echo  Uploaded images are not in the archive: copy the matching .uploads folder back into api\uploads if needed.
if "%~2"=="" pause
exit /b 0

:usage
echo  Usage: scripts\restore.bat ^<archive.gz^> ^<target database^> [container] [source database]
:fail
echo.
echo  Restore did not finish. See the message above.
exit /b 1
