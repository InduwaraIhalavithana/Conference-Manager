@echo off
REM Backs up the MongoDB database and the uploaded images into backups\ (git-ignored).
REM   scripts\backup.bat [label] [container] [database]
REM Defaults: label "manual", container cm3-mongo, database conferencehub. It only reads from the database.
REM Makes backups\conferencehub_<date>_<label>.archive.gz, a .counts.txt next to it (documents per collection)
REM and a .uploads folder (copy of api\uploads). Restore with scripts\restore.bat. See docs\backup.md.
setlocal
set "ROOT=%~dp0..\"
set "LABEL=%~1"
if "%LABEL%"=="" set "LABEL=manual"
set "CONTAINER=%~2"
if "%CONTAINER%"=="" set "CONTAINER=cm3-mongo"
set "DBNAME=%~3"
if "%DBNAME%"=="" set "DBNAME=conferencehub"

where docker >nul 2>&1 || set "PATH=%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin;%PATH%"
where docker >nul 2>&1 || ( echo  [!] Docker was not found. Start Docker Desktop first. & goto :fail )

for /f %%D in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd"') do set "TODAY=%%D"
set "BASE=%ROOT%backups\conferencehub_%TODAY%_%LABEL%"
if not exist "%ROOT%backups" mkdir "%ROOT%backups"
if exist "%BASE%.archive.gz" ( echo  [!] %BASE%.archive.gz already exists. Use another label. & goto :fail )

echo.
echo  Backing up database "%DBNAME%" from container "%CONTAINER%"
echo  Into          %BASE%.*
echo.

docker exec %CONTAINER% mongodump --quiet --db %DBNAME% --archive=/tmp/cm-backup.archive.gz --gzip || goto :fail
docker cp %CONTAINER%:/tmp/cm-backup.archive.gz "%BASE%.archive.gz" >nul || goto :fail
docker exec %CONTAINER% rm -f /tmp/cm-backup.archive.gz

docker cp "%~dp0counts.js" %CONTAINER%:/tmp/cm-counts.js >nul || goto :fail
docker exec %CONTAINER% mongosh --quiet "mongodb://localhost:27017/%DBNAME%" --file /tmp/cm-counts.js > "%BASE%.counts.txt" || goto :fail
docker exec %CONTAINER% rm -f /tmp/cm-counts.js

if exist "%ROOT%api\uploads" (
    robocopy "%ROOT%api\uploads" "%BASE%.uploads" /E /NFL /NDL /NJH /NJS /NP >nul
    if errorlevel 8 ( echo  [!] Copying api\uploads failed. & goto :fail )
) else (
    echo  api\uploads does not exist: no images to copy.
)

echo  Done. Documents per collection:
type "%BASE%.counts.txt"
echo.
echo  Keep the three files together. Restore: scripts\restore.bat "%BASE%.archive.gz" ^<test database^>
if "%~1"=="" pause
exit /b 0

:fail
echo.
echo  Backup FAILED. Nothing was changed in the database.
if "%~1"=="" pause
exit /b 1
