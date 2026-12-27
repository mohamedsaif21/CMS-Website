@echo off
cd D:\Projects\Client\kavis-construction
node -e "const {Prisma} = require('@prisma/client'); const prisma = new Prisma(); prisma.$connect().then(() => prisma.mediaAsset.count().then(c => { console.log('Row count:', c); prisma.$disconnect(); })).catch(e => { console.error(e); prisma.$disconnect(); process.exit(1); })"