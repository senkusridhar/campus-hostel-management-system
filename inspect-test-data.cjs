const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

async function main() {
    console.log("\n========== HOSTELS ==========");
    console.log(await prisma.hostel.findMany({
        select: { id: true, name: true, code: true }
    }));

    console.log("\n========== BLOCKS ==========");
    console.log(await prisma.block.findMany({
        select: { id: true, name: true, code: true, hostelId: true }
    }));

    console.log("\n========== FLOORS ==========");
    console.log(await prisma.floor.findMany({
        select: { id: true, name: true, floorNumber: true, blockId: true }
    }));

    console.log("\n========== ROOMS ==========");
    console.log(await prisma.room.findMany({
        select: {
            id: true,
            roomNumber: true,
            capacity: true,
            floorId: true,
            status: true
        }
    }));

    console.log("\n========== STUDENTS ==========");
    console.log(await prisma.student.findMany({
        select: {
            id: true,
            name: true,
            gender: true
        }
    }));
}

main()
    .catch(console.error)
    .finally(() => prisma.$disconnect());
