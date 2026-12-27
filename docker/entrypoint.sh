#!/bin/sh
# Safe on every start: create missing tables, apply pending migrations, run the server.
set -e

# Tables first: the migrations alter existing tables
node -e "
const db = require('./dist/models/database-pg').PostgreSQLDatabase.getInstance()
db.initialize().then(() => db.close()).catch(() => process.exit(1))
"
node scripts/migrate.js

exec node dist/index.js
