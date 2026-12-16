const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

async function main() {
    const database = await prisma.$queryRaw`
        SELECT current_database() AS database
    `;

    const users = await prisma.user.count();
    const hostels = await prisma.hostel.count();
    const rooms = await prisma.room.count();

    console.log("\nTEST DATABASE VERIFICATION");
    console.log("--------------------------");
    console.log("Database:", database[0].database);
    console.log("Users:", users);
    console.log("Hostels:", hostels);
    console.log("Rooms:", rooms);
}

main()
    .catch(console.error)
    .finally(() => prisma.$disconnect());
