param([string]$MigrationName)

cd 'D:\Projects\Client\kavis-construction'
& '.\node_modules\.bin\prisma' migrate dev --create-only --name $MigrationName