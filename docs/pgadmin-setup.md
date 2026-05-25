# PostgreSQL / pgAdmin Setup

PostgreSQL 18 is installed on this system at:

```text
C:\Program Files\PostgreSQL\18
```

The `psql` tool exists, but it requires the local PostgreSQL password. Use pgAdmin for the setup unless you want to provide the password and run the scripts from terminal.

## Create Database In pgAdmin

1. Open pgAdmin.
2. Connect to your local PostgreSQL server.
3. Expand `Servers > PostgreSQL 18 > Databases`.
4. Right-click `Databases`.
5. Select `Create > Database`.
6. Enter database name:

```text
suncontracter_erp
```

7. Set owner as:

```text
postgres
```

8. Click `Save`.

## Import Schema

1. Click the new `suncontracter_erp` database.
2. Open `Tools > Query Tool`.
3. Open and run:

```text
C:\Users\kdhee\OneDrive\Documents\suncontracter\database\schema.sql
```

4. Open and run:

```text
C:\Users\kdhee\OneDrive\Documents\suncontracter\database\02_seed_roles.sql
```

5. For the current lightweight API scaffold, open and run:

```text
C:\Users\kdhee\OneDrive\Documents\suncontracter\database\03_dev_api_compatibility.sql
```

6. Seed development login users:

```text
C:\Users\kdhee\OneDrive\Documents\suncontracter\database\04_seed_auth_users.sql
```

7. Add notification read tracking:

```text
C:\Users\kdhee\OneDrive\Documents\suncontracter\database\05_notification_reads.sql
```

## Optional SQL Database Creation

If you prefer creating the database from Query Tool while connected to the default `postgres` database, run:

```text
C:\Users\kdhee\OneDrive\Documents\suncontracter\database\00_pgadmin_create_database.sql
```

If `suncontracter_erp` already exists, do not run the `CREATE DATABASE` line again.

## Connection Details For The App

Use these values when connecting the backend to PostgreSQL:

```text
DB_HOST=localhost
DB_PORT=5432
DB_NAME=suncontracter_erp
DB_USER=postgres
DB_PASSWORD=<your PostgreSQL password>
```

The optional app role created by the setup script is:

```text
DB_USER=suncontracter_app
DB_PASSWORD=ChangeMe_StrongPassword_123
```

Change that password before production use.
