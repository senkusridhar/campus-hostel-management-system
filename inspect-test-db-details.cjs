const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

async function main() {
    console.log("\n========== STUDENTS ==========");

    const students = await prisma.student.findMany({
        select: {
            id: true,
            studentId: true,
            firstName: true,
            lastName: true,
            status: true
        }
    });

    console.dir(students, { depth: null });

    console.log("\n========== BEDS ==========");

    const beds = await prisma.bed.findMany({
        select: {
            id: true,
            bedNumber: true,
            status: true,
            room: {
                select: {
                    roomNumber: true
                }
            }
        }
    });

    console.dir(beds, { depth: null });

    console.log("\n========== ROOM ALLOCATIONS ==========");

    const allocations = await prisma.roomAllocation.findMany({
        select: {
            id: true,
            studentId: true,
            bedId: true,
            status: true,
            student: {
                select: {
                    studentId: true,
                    firstName: true,
                    lastName: true
                }
            },
            bed: {
                select: {
                    bedNumber: true,
                    room: {
                        select: {
                            roomNumber: true
                        }
                    }
                }
            }
        }
    });

    console.dir(allocations, { depth: null });
}

main()
    .catch(console.error)
    .finally(() => prisma.$disconnect());
