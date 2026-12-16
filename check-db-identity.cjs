const { PrismaClient } = require("@prisma/client");

async function main() {
  const prisma = new PrismaClient();

  try {
    const result = await prisma.$queryRaw`
      SELECT
        current_database() AS db,
        inet_server_addr()::text AS server,
        (SELECT oid FROM pg_database WHERE datname = current_database()) AS db_oid
    `;

    console.log(result);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
