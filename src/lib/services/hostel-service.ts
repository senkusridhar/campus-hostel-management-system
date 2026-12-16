import { prisma } from '@/lib/db/prisma';
import { Prisma } from '@prisma/client';
import {
  Hostel,
  Block,
  Floor,
  Room,
  RoomAssetItem,
  RoomChangeRequestItem,
  RoomAllocationHistoryItem,
  AssignedStudentInfo,
} from '@/types';
import {
  AppError,
  ValidationError,
  NotFoundError,
  ConflictError,
  DatabaseError,
  isDemoFallbackAllowed,
  validateRequiredString,
  normalizeCode,
  validateCapacity,
  validatePositiveNumber,
} from './service-helpers';

// ==========================================
// IN-MEMORY FALLBACK STORE (Resilient Data)
// ==========================================

export interface MemoryHostel {
  id: string;
  name: string;
  code: string;
  genderCategory: string;
  address?: string;
  capacity: number;
  isActive: boolean;
  wardenId?: string;
  wardenName?: string;
  wardenPhone?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MemoryBlock {
  id: string;
  hostelId: string;
  name: string;
  code: string;
  genderCategory?: string;
  numberOfFloors: number;
  isActive: boolean;
}

export interface MemoryFloor {
  id: string;
  blockId: string;
  floorNumber: number;
  name: string;
  isActive: boolean;
}

export interface MemoryBed {
  id: string;
  roomId: string;
  bedNumber: string;
  status: 'AVAILABLE' | 'OCCUPIED' | 'MAINTENANCE' | 'RESERVED';
}

export interface MemoryRoom {
  id: string;
  floorId: string;
  roomNumber: string;
  roomType: string;
  capacity: number;
  genderCategory?: string;
  status: 'VACANT' | 'PARTIALLY_OCCUPIED' | 'OCCUPIED' | 'FULL' | 'MAINTENANCE' | 'RESERVED' | 'BLOCKED';
  maintenanceReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MemoryAllocation {
  id: string;
  studentId: string;
  studentName: string;
  studentRegNo: string;
  department: string;
  gender: string;
  bedId: string;
  roomId: string;
  allocatedAt: string;
  vacatedAt?: string;
  status: 'ACTIVE' | 'VACATED' | 'TRANSFERRED' | 'CANCELLED';
  reason?: string;
  allocatedById?: string;
  allocatedByName?: string;
}

export interface MemoryRoomAsset {
  id: string;
  roomId: string;
  assetType: string;
  quantity: number;
  condition: 'GOOD' | 'FAIR' | 'DAMAGED' | 'MISSING' | 'REPAIR_REQUIRED';
  serialNumber?: string;
  lastInspectedAt?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MemoryRoomChange {
  id: string;
  studentId: string;
  studentName: string;
  studentRegNo: string;
  department: string;
  currentRoomId: string;
  currentBedId?: string;
  preferredRoomId: string;
  reason: string;
  comment?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  wardenRemarks?: string;
  reviewedById?: string;
  reviewedByName?: string;
  createdAt: string;
  updatedAt: string;
}

// Initial In-Memory Seed Data for Instant Resilient Fallback
const memoryHostels: MemoryHostel[] = [
  {
    id: 'hostel-bha',
    name: 'Boys Hostel A',
    code: 'BHA',
    genderCategory: 'Boys',
    address: 'North Campus, Engineering Block East',
    capacity: 700,
    isActive: true,
    wardenId: 'demo-warden-01',
    wardenName: 'Chief Warden Dr. Ramesh',
    wardenPhone: '+91 98000 00002',
    createdAt: new Date(Date.now() - 30 * 86400000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'hostel-gha',
    name: 'Girls Hostel A',
    code: 'GHA',
    genderCategory: 'Girls',
    address: 'South Campus, Medical Block West',
    capacity: 680,
    isActive: true,
    wardenId: 'demo-warden-02',
    wardenName: 'Dr. Sunita Rao',
    wardenPhone: '+91 98000 00012',
    createdAt: new Date(Date.now() - 30 * 86400000).toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

const memoryBlocks: MemoryBlock[] = [
  { id: 'blk-a1', hostelId: 'hostel-bha', name: 'Block A', code: 'BLK-A', genderCategory: 'Boys', numberOfFloors: 4, isActive: true },
  { id: 'blk-b1', hostelId: 'hostel-bha', name: 'Block B', code: 'BLK-B', genderCategory: 'Boys', numberOfFloors: 4, isActive: true },
  { id: 'blk-c1', hostelId: 'hostel-bha', name: 'Block C', code: 'BLK-C', genderCategory: 'Boys', numberOfFloors: 3, isActive: true },
  { id: 'blk-ga1', hostelId: 'hostel-gha', name: 'Block A (Girls)', code: 'G-BLK-A', genderCategory: 'Girls', numberOfFloors: 4, isActive: true },
  { id: 'blk-gb1', hostelId: 'hostel-gha', name: 'Block B (Girls)', code: 'G-BLK-B', genderCategory: 'Girls', numberOfFloors: 4, isActive: true },
];

const memoryFloors: MemoryFloor[] = [
  { id: 'flr-bha-1', blockId: 'blk-a1', floorNumber: 1, name: 'Ground Floor', isActive: true },
  { id: 'flr-bha-2', blockId: 'blk-a1', floorNumber: 2, name: 'First Floor', isActive: true },
  { id: 'flr-bha-3', blockId: 'blk-a1', floorNumber: 3, name: 'Second Floor', isActive: true },
  { id: 'flr-bha-4', blockId: 'blk-a1', floorNumber: 4, name: 'Third Floor', isActive: true },
  { id: 'flr-ga-1', blockId: 'blk-ga1', floorNumber: 1, name: 'Ground Floor', isActive: true },
  { id: 'flr-ga-2', blockId: 'blk-ga1', floorNumber: 2, name: 'First Floor', isActive: true },
];

const memoryRooms: MemoryRoom[] = [
  { id: 'rm-101', floorId: 'flr-bha-1', roomNumber: '101', roomType: 'Double Occupancy', capacity: 2, status: 'OCCUPIED', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'rm-102', floorId: 'flr-bha-1', roomNumber: '102', roomType: 'Double Occupancy', capacity: 2, status: 'PARTIALLY_OCCUPIED', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'rm-103', floorId: 'flr-bha-1', roomNumber: '103', roomType: 'Double Occupancy', capacity: 2, status: 'VACANT', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'rm-104', floorId: 'flr-bha-1', roomNumber: '104', roomType: 'Single Occupancy', capacity: 1, status: 'MAINTENANCE', maintenanceReason: 'Water pipe leakage and dampness repair', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'rm-201', floorId: 'flr-bha-2', roomNumber: '201', roomType: 'Triple Occupancy', capacity: 3, status: 'OCCUPIED', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'rm-202', floorId: 'flr-bha-2', roomNumber: '202', roomType: 'Double Occupancy', capacity: 2, status: 'VACANT', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'rm-205', floorId: 'flr-bha-2', roomNumber: '205', roomType: 'Double Occupancy', capacity: 2, status: 'VACANT', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'rm-g101', floorId: 'flr-ga-1', roomNumber: 'G-101', roomType: 'Double Occupancy', capacity: 2, status: 'OCCUPIED', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'rm-g102', floorId: 'flr-ga-1', roomNumber: 'G-102', roomType: 'Double Occupancy', capacity: 2, status: 'VACANT', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
];

const memoryBeds: MemoryBed[] = [
  { id: 'bed-101-a', roomId: 'rm-101', bedNumber: '101-A', status: 'OCCUPIED' },
  { id: 'bed-101-b', roomId: 'rm-101', bedNumber: '101-B', status: 'OCCUPIED' },
  { id: 'bed-102-a', roomId: 'rm-102', bedNumber: '102-A', status: 'OCCUPIED' },
  { id: 'bed-102-b', roomId: 'rm-102', bedNumber: '102-B', status: 'AVAILABLE' },
  { id: 'bed-103-a', roomId: 'rm-103', bedNumber: '103-A', status: 'AVAILABLE' },
  { id: 'bed-103-b', roomId: 'rm-103', bedNumber: '103-B', status: 'AVAILABLE' },
  { id: 'bed-104-a', roomId: 'rm-104', bedNumber: '104-A', status: 'MAINTENANCE' },
  { id: 'bed-201-a', roomId: 'rm-201', bedNumber: '201-A', status: 'OCCUPIED' },
  { id: 'bed-201-b', roomId: 'rm-201', bedNumber: '201-B', status: 'OCCUPIED' },
  { id: 'bed-201-c', roomId: 'rm-201', bedNumber: '201-C', status: 'OCCUPIED' },
  { id: 'bed-202-a', roomId: 'rm-202', bedNumber: '202-A', status: 'AVAILABLE' },
  { id: 'bed-202-b', roomId: 'rm-202', bedNumber: '202-B', status: 'AVAILABLE' },
  { id: 'bed-205-a', roomId: 'rm-205', bedNumber: '205-A', status: 'AVAILABLE' },
  { id: 'bed-205-b', roomId: 'rm-205', bedNumber: '205-B', status: 'AVAILABLE' },
  { id: 'bed-g101-a', roomId: 'rm-g101', bedNumber: 'G-101-A', status: 'OCCUPIED' },
  { id: 'bed-g101-b', roomId: 'rm-g101', bedNumber: 'G-101-B', status: 'OCCUPIED' },
  { id: 'bed-g102-a', roomId: 'rm-g102', bedNumber: 'G-102-A', status: 'AVAILABLE' },
  { id: 'bed-g102-b', roomId: 'rm-g102', bedNumber: 'G-102-B', status: 'AVAILABLE' },
];

const memoryAllocations: MemoryAllocation[] = [
  {
    id: 'alloc-1',
    studentId: 'demo-student-01',
    studentName: 'Rahul Kumar',
    studentRegNo: 'STU2024012',
    department: 'Computer Science & Engineering',
    gender: 'Male',
    bedId: 'bed-101-a',
    roomId: 'rm-101',
    allocatedAt: new Date(Date.now() - 60 * 86400000).toISOString(),
    status: 'ACTIVE',
    allocatedById: 'admin-01',
    allocatedByName: 'Super Administrator',
  },
  {
    id: 'alloc-2',
    studentId: 'stu-demo-02',
    studentName: 'Amit Verma',
    studentRegNo: 'STU2024018',
    department: 'Mechanical Engineering',
    gender: 'Male',
    bedId: 'bed-101-b',
    roomId: 'rm-101',
    allocatedAt: new Date(Date.now() - 55 * 86400000).toISOString(),
    status: 'ACTIVE',
    allocatedById: 'admin-01',
    allocatedByName: 'Super Administrator',
  },
  {
    id: 'alloc-3',
    studentId: 'stu-demo-03',
    studentName: 'Vikas Sharma',
    studentRegNo: 'STU2024033',
    department: 'Civil Engineering',
    gender: 'Male',
    bedId: 'bed-102-a',
    roomId: 'rm-102',
    allocatedAt: new Date(Date.now() - 40 * 86400000).toISOString(),
    status: 'ACTIVE',
    allocatedById: 'demo-warden-01',
    allocatedByName: 'Chief Warden Dr. Ramesh',
  },
  {
    id: 'alloc-4',
    studentId: 'stu-demo-04',
    studentName: 'Priya Sharma',
    studentRegNo: 'STU2024051',
    department: 'Electronics & Communication',
    gender: 'Female',
    bedId: 'bed-g101-a',
    roomId: 'rm-g101',
    allocatedAt: new Date(Date.now() - 50 * 86400000).toISOString(),
    status: 'ACTIVE',
    allocatedById: 'demo-warden-02',
    allocatedByName: 'Dr. Sunita Rao',
  },
  {
    id: 'alloc-5',
    studentId: 'stu-demo-05',
    studentName: 'Ananya Gupta',
    studentRegNo: 'STU2024058',
    department: 'Biotechnology',
    gender: 'Female',
    bedId: 'bed-g101-b',
    roomId: 'rm-g101',
    allocatedAt: new Date(Date.now() - 50 * 86400000).toISOString(),
    status: 'ACTIVE',
    allocatedById: 'demo-warden-02',
    allocatedByName: 'Dr. Sunita Rao',
  },
];

const memoryAssets: MemoryRoomAsset[] = [
  { id: 'asset-1', roomId: 'rm-101', assetType: 'Bed', quantity: 2, condition: 'GOOD', serialNumber: 'BED-101-01', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'asset-2', roomId: 'rm-101', assetType: 'Study Table', quantity: 2, condition: 'GOOD', serialNumber: 'TBL-101-01', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'asset-3', roomId: 'rm-101', assetType: 'Chair', quantity: 2, condition: 'FAIR', serialNumber: 'CHR-101-01', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'asset-4', roomId: 'rm-101', assetType: 'Cupboard', quantity: 2, condition: 'GOOD', serialNumber: 'CPB-101-01', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'asset-5', roomId: 'rm-101', assetType: 'Ceiling Fan', quantity: 1, condition: 'REPAIR_REQUIRED', serialNumber: 'FAN-101-01', notes: 'Speed regulator needs maintenance', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
  { id: 'asset-6', roomId: 'rm-101', assetType: 'Tube Light', quantity: 2, condition: 'GOOD', serialNumber: 'LGT-101-01', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() },
];

const memoryRoomChanges: MemoryRoomChange[] = [];

// Helper: Get student profile info
export interface StudentInfo {
  id: string;
  studentId: string;
  firstName: string;
  lastName: string;
  department: string;
  branch: string;
  academicYear: string;
  gender: string;
  status: string;
}

export const DEMO_STUDENTS: Record<string, StudentInfo> = {
  'demo-student-01': {
    id: 'demo-student-01',
    studentId: 'STU2024012',
    firstName: 'Rahul',
    lastName: 'Kumar',
    department: 'Computer Science & Engineering',
    branch: 'B.Tech CSE',
    academicYear: '3rd Year',
    gender: 'Male',
    status: 'Active',
  },
  'STU2024012': {
    id: 'demo-student-01',
    studentId: 'STU2024012',
    firstName: 'Rahul',
    lastName: 'Kumar',
    department: 'Computer Science & Engineering',
    branch: 'B.Tech CSE',
    academicYear: '3rd Year',
    gender: 'Male',
    status: 'Active',
  },
  'stu-demo-02': {
    id: 'stu-demo-02',
    studentId: 'STU2024018',
    firstName: 'Amit',
    lastName: 'Verma',
    department: 'Mechanical Engineering',
    branch: 'B.Tech ME',
    academicYear: '3rd Year',
    gender: 'Male',
    status: 'Active',
  },
  'STU2024018': {
    id: 'stu-demo-02',
    studentId: 'STU2024018',
    firstName: 'Amit',
    lastName: 'Verma',
    department: 'Mechanical Engineering',
    branch: 'B.Tech ME',
    academicYear: '3rd Year',
    gender: 'Male',
    status: 'Active',
  },
  'stu-demo-03': {
    id: 'stu-demo-03',
    studentId: 'STU2024033',
    firstName: 'Vikas',
    lastName: 'Sharma',
    department: 'Civil Engineering',
    branch: 'B.Tech CE',
    academicYear: '2nd Year',
    gender: 'Male',
    status: 'Active',
  },
  'STU2024033': {
    id: 'stu-demo-03',
    studentId: 'STU2024033',
    firstName: 'Vikas',
    lastName: 'Sharma',
    department: 'Civil Engineering',
    branch: 'B.Tech CE',
    academicYear: '2nd Year',
    gender: 'Male',
    status: 'Active',
  },
  'stu-demo-04': {
    id: 'stu-demo-04',
    studentId: 'STU2024051',
    firstName: 'Priya',
    lastName: 'Sharma',
    department: 'Electronics & Communication',
    branch: 'B.Tech ECE',
    academicYear: '3rd Year',
    gender: 'Female',
    status: 'Active',
  },
  'STU2024051': {
    id: 'stu-demo-04',
    studentId: 'STU2024051',
    firstName: 'Priya',
    lastName: 'Sharma',
    department: 'Electronics & Communication',
    branch: 'B.Tech ECE',
    academicYear: '3rd Year',
    gender: 'Female',
    status: 'Active',
  },
  'stu-demo-05': {
    id: 'stu-demo-05',
    studentId: 'STU2024058',
    firstName: 'Ananya',
    lastName: 'Gupta',
    department: 'Biotechnology',
    branch: 'B.Tech BT',
    academicYear: '2nd Year',
    gender: 'Female',
    status: 'Active',
  },
  'STU2024058': {
    id: 'stu-demo-05',
    studentId: 'STU2024058',
    firstName: 'Ananya',
    lastName: 'Gupta',
    department: 'Biotechnology',
    branch: 'B.Tech BT',
    academicYear: '2nd Year',
    gender: 'Female',
    status: 'Active',
  },
  'stu-demo-06': {
    id: 'stu-demo-06',
    studentId: 'STU2024099',
    firstName: 'Karan',
    lastName: 'Mehta',
    department: 'Computer Science & Engineering',
    branch: 'B.Tech CSE',
    academicYear: '1st Year',
    gender: 'Male',
    status: 'Active',
  },
  'STU2024099': {
    id: 'stu-demo-06',
    studentId: 'STU2024099',
    firstName: 'Karan',
    lastName: 'Mehta',
    department: 'Computer Science & Engineering',
    branch: 'B.Tech CSE',
    academicYear: '1st Year',
    gender: 'Male',
    status: 'Active',
  },
  'stu-demo-07': {
    id: 'stu-demo-07',
    studentId: 'STU2024088',
    firstName: 'Rohan',
    lastName: 'Sen',
    department: 'Information Technology',
    branch: 'B.Tech IT',
    academicYear: '2nd Year',
    gender: 'Male',
    status: 'Active',
  },
  'STU2024088': {
    id: 'stu-demo-07',
    studentId: 'STU2024088',
    firstName: 'Rohan',
    lastName: 'Sen',
    department: 'Information Technology',
    branch: 'B.Tech IT',
    academicYear: '2nd Year',
    gender: 'Male',
    status: 'Active',
  },
  'stu-demo-08': {
    id: 'stu-demo-08',
    studentId: 'STU2024077',
    firstName: 'Aditya',
    lastName: 'Rao',
    department: 'Mechanical Engineering',
    branch: 'B.Tech ME',
    academicYear: '1st Year',
    gender: 'Male',
    status: 'Active',
  },
  'STU2024077': {
    id: 'stu-demo-08',
    studentId: 'STU2024077',
    firstName: 'Aditya',
    lastName: 'Rao',
    department: 'Mechanical Engineering',
    branch: 'B.Tech ME',
    academicYear: '1st Year',
    gender: 'Male',
    status: 'Active',
  },
};

export function findStudent(query: string): StudentInfo | null {
  if (DEMO_STUDENTS[query]) return DEMO_STUDENTS[query];
  const found = Object.values(DEMO_STUDENTS).find(
    (s) =>
      s.id === query ||
      s.studentId === query ||
      s.studentId.toLowerCase() === query.toLowerCase() ||
      (query === 'demo-student-01' && s.studentId === 'STU2024012')
  );
  return found || null;
}

// ==========================================
// HOSTEL MANAGEMENT SERVICES
// ==========================================

export async function listHostels(): Promise<Hostel[]> {
  try {
    const dbHostels = await prisma.hostel.findMany({
      include: {
        blocks: {
          include: {
            floors: {
              include: {
                rooms: {
                  include: {
                    beds: {
                      include: {
                        allocations: {
                          where: { status: 'ACTIVE' },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        wardenHostels: {
          include: {
            warden: true,
          },
        },
      },
      orderBy: { name: 'asc' },
    });

    if (dbHostels && dbHostels.length > 0) {
      return dbHostels.map((h) => {
        let totalBeds = 0;
        let occupiedBeds = 0;
        let totalRooms = 0;
        let totalFloors = 0;

        h.blocks.forEach((b) => {
          totalFloors += b.floors.length;
          b.floors.forEach((f) => {
            totalRooms += f.rooms.length;
            f.rooms.forEach((r) => {
              totalBeds += r.capacity;
              const activeCount = r.beds.reduce(
                (sum, bed) => sum + (bed.allocations.length > 0 ? 1 : 0),
                0
              );
              occupiedBeds += activeCount;
            });
          });
        });

        // Use configured hostel capacity if greater than mapped room capacity
        const capacity = Math.max(h.capacity, totalBeds);
        const available = Math.max(0, capacity - occupiedBeds);
        const warden = h.wardenHostels[0]?.warden;

        return {
          id: h.id,
          name: h.name,
          code: h.code,
          gender: h.genderCategory,
          address: h.address || 'Campus Residential Zone',
          capacity,
          occupied: occupiedBeds,
          available,
          blocksCount: h.blocks.length,
          floorsCount: totalFloors,
          roomsCount: totalRooms,
          isActive: h.isActive,
          wardenName: warden?.name || 'Chief Warden',
          wardenPhone: warden?.phone || '+91 98000 00002',
          wardenId: warden?.id,
        };
      });
    }
  } catch (error) {
    console.warn('DB listHostels failed, falling back to memory store:', error);
  }

  // Fallback to memory store
  return memoryHostels.map((h) => {
    const blocks = memoryBlocks.filter((b) => b.hostelId === h.id);
    const blockIds = blocks.map((b) => b.id);
    const floors = memoryFloors.filter((f) => blockIds.includes(f.blockId));
    const floorIds = floors.map((f) => f.id);
    const rooms = memoryRooms.filter((r) => floorIds.includes(r.floorId));
    const roomIds = rooms.map((r) => r.id);
    const activeAllocations = memoryAllocations.filter(
      (a) => a.status === 'ACTIVE' && roomIds.includes(a.roomId)
    );

    const mappedCapacity = rooms.reduce((sum, r) => sum + r.capacity, 0);
    const capacity = Math.max(h.capacity, mappedCapacity);
    const occupied = activeAllocations.length;
    const available = Math.max(0, capacity - occupied);

    return {
      id: h.id,
      name: h.name,
      code: h.code,
      gender: h.genderCategory,
      address: h.address,
      capacity,
      occupied,
      available,
      blocksCount: blocks.length,
      floorsCount: floors.length,
      roomsCount: rooms.length,
      isActive: h.isActive,
      wardenName: h.wardenName,
      wardenPhone: h.wardenPhone,
      wardenId: h.wardenId,
    };
  });
}

export async function createHostel(data: {
  name: string;
  code: string;
  genderCategory: string;
  address?: string;
  capacity: number;
  isActive?: boolean;
}): Promise<Hostel> {
  const name = validateRequiredString(data.name, 'Hostel name');
  const code = normalizeCode(data.code, 'Hostel code');
  const capacity = validateCapacity(data.capacity, 'Hostel capacity');
  const genderCategory = validateRequiredString(data.genderCategory, 'Gender category');

  try {
    const created = await prisma.hostel.create({
      data: {
        name,
        code,
        genderCategory,
        address: data.address,
        capacity,
        isActive: data.isActive !== undefined ? data.isActive : true,
      },
    });

    const newHostelItem: Hostel = {
      id: created.id,
      name: created.name,
      code: created.code,
      gender: created.genderCategory,
      address: created.address || undefined,
      capacity: created.capacity,
      occupied: 0,
      available: created.capacity,
      blocksCount: 0,
      floorsCount: 0,
      roomsCount: 0,
      isActive: created.isActive,
    };

    memoryHostels.push({
      id: created.id,
      name: created.name,
      code: created.code,
      genderCategory: created.genderCategory,
      address: created.address || undefined,
      capacity: created.capacity,
      isActive: created.isActive,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    });

    return newHostelItem;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new ConflictError(`A hostel with code "${code}" already exists.`);
    }

    if (!isDemoFallbackAllowed()) {
      throw error;
    }

    console.warn('DB createHostel unreachable, falling back to memory store:', error);
    const existingMem = memoryHostels.find((h) => h.code === code);
    if (existingMem) {
      throw new ConflictError(`A hostel with code "${code}" already exists.`);
    }

    const newHostel: MemoryHostel = {
      id: `hostel-${Date.now()}`,
      name,
      code,
      genderCategory,
      address: data.address,
      capacity,
      isActive: data.isActive !== undefined ? data.isActive : true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    memoryHostels.push(newHostel);

    return {
      id: newHostel.id,
      name: newHostel.name,
      code: newHostel.code,
      gender: newHostel.genderCategory,
      address: newHostel.address,
      capacity: newHostel.capacity,
      occupied: 0,
      available: newHostel.capacity,
      blocksCount: 0,
      floorsCount: 0,
      roomsCount: 0,
      isActive: newHostel.isActive,
    };
  }
}

export async function updateHostel(
  id: string,
  data: {
    name?: string;
    code?: string;
    genderCategory?: string;
    address?: string;
    capacity?: number;
    isActive?: boolean;
    wardenId?: string;
  }
): Promise<Hostel | null> {
  const code = data.code ? normalizeCode(data.code, 'Hostel code') : undefined;
  const capacity = data.capacity !== undefined ? validateCapacity(data.capacity, 'Hostel capacity') : undefined;

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.hostel.update({
        where: { id },
        data: {
          ...(data.name && { name: data.name.trim() }),
          ...(code && { code }),
          ...(data.genderCategory && { genderCategory: data.genderCategory }),
          ...(data.address !== undefined && { address: data.address }),
          ...(capacity !== undefined && { capacity }),
          ...(data.isActive !== undefined && { isActive: data.isActive }),
        },
      });

      if (data.wardenId) {
        await tx.wardenHostel.upsert({
          where: { wardenId_hostelId: { wardenId: data.wardenId, hostelId: id } },
          update: {},
          create: { wardenId: data.wardenId, hostelId: id },
        });
      }

      return u;
    });

    const mem = memoryHostels.find((h) => h.id === id);
    if (mem) {
      if (data.name) mem.name = data.name.trim();
      if (code) mem.code = code;
      if (data.genderCategory) mem.genderCategory = data.genderCategory;
      if (data.address !== undefined) mem.address = data.address;
      if (capacity !== undefined) mem.capacity = capacity;
      if (data.isActive !== undefined) mem.isActive = data.isActive;
      if (data.wardenId) mem.wardenId = data.wardenId;
      mem.updatedAt = new Date().toISOString();
    }

    const hostels = await listHostels();
    return hostels.find((h) => h.id === id) || null;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        throw new ConflictError(`Hostel code "${code}" is already in use by another hostel.`);
      }
      if (error.code === 'P2025') {
        throw new NotFoundError(`Hostel with ID "${id}" was not found.`);
      }
    }

    if (!isDemoFallbackAllowed()) {
      throw error;
    }

    console.warn('DB updateHostel unreachable, checking memory store:', error);
    const existing = memoryHostels.find((h) => h.id === id || h.code === id);
    if (!existing) return null;

    if (data.name) existing.name = data.name.trim();
    if (code) existing.code = code;
    if (data.genderCategory) existing.genderCategory = data.genderCategory;
    if (data.address !== undefined) existing.address = data.address;
    if (capacity !== undefined) existing.capacity = capacity;
    if (data.isActive !== undefined) existing.isActive = data.isActive;
    if (data.wardenId) existing.wardenId = data.wardenId;
    existing.updatedAt = new Date().toISOString();

    const hostels = await listHostels();
    return hostels.find((h) => h.id === existing.id) || null;
  }
}

// ==========================================
// BLOCK MANAGEMENT SERVICES
// ==========================================

export async function listBlocks(hostelId?: string): Promise<Block[]> {
  try {
    const dbBlocks = await prisma.block.findMany({
      where: hostelId ? { hostelId } : undefined,
      include: {
        hostel: true,
        floors: {
          include: {
            rooms: {
              include: {
                beds: {
                  include: {
                    allocations: {
                      where: { status: 'ACTIVE' },
                    },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { name: 'asc' },
    });

    if (dbBlocks && dbBlocks.length > 0) {
      return dbBlocks.map((b) => {
        let totalRooms = 0;
        let totalBeds = 0;
        let occupiedBeds = 0;

        b.floors.forEach((f) => {
          totalRooms += f.rooms.length;
          f.rooms.forEach((r) => {
            totalBeds += r.capacity;
            const active = r.beds.reduce(
              (sum, bed) => sum + (bed.allocations.length > 0 ? 1 : 0),
              0
            );
            occupiedBeds += active;
          });
        });

        return {
          id: b.id,
          hostelId: b.hostelId,
          hostelName: b.hostel.name,
          name: b.name,
          code: b.code,
          genderCategory: b.genderCategory || b.hostel.genderCategory,
          floorsCount: b.numberOfFloors || b.floors.length,
          totalRooms,
          totalBeds,
          occupiedBeds,
          availableBeds: Math.max(0, totalBeds - occupiedBeds),
          isActive: b.isActive,
        };
      });
    }
  } catch (error) {
    console.warn('DB listBlocks failed, using memory store:', error);
  }

  // Memory fallback
  const filteredBlocks = hostelId
    ? memoryBlocks.filter((b) => b.hostelId === hostelId)
    : memoryBlocks;

  return filteredBlocks.map((b) => {
    const hostel = memoryHostels.find((h) => h.id === b.hostelId);
    const floors = memoryFloors.filter((f) => f.blockId === b.id);
    const floorIds = floors.map((f) => f.id);
    const rooms = memoryRooms.filter((r) => floorIds.includes(r.floorId));
    const roomIds = rooms.map((r) => r.id);
    const activeAllocations = memoryAllocations.filter(
      (a) => a.status === 'ACTIVE' && roomIds.includes(a.roomId)
    );

    const totalBeds = rooms.reduce((sum, r) => sum + r.capacity, 0) || 120;
    const occupiedBeds = activeAllocations.length || 80;

    return {
      id: b.id,
      hostelId: b.hostelId,
      hostelName: hostel?.name || 'Boys Hostel A',
      name: b.name,
      code: b.code,
      genderCategory: b.genderCategory || hostel?.genderCategory || 'Boys',
      floorsCount: b.numberOfFloors,
      totalRooms: rooms.length || 30,
      totalBeds,
      occupiedBeds,
      availableBeds: Math.max(0, totalBeds - occupiedBeds),
      isActive: b.isActive,
    };
  });
}

export async function createBlock(data: {
  hostelId: string;
  name: string;
  code: string;
  numberOfFloors: number;
  genderCategory?: string;
  isActive?: boolean;
}): Promise<Block> {
  const name = validateRequiredString(data.name, 'Block name');
  const code = normalizeCode(data.code, 'Block code');
  const numberOfFloors = validatePositiveNumber(data.numberOfFloors, 'Number of floors');
  const hostelId = validateRequiredString(data.hostelId, 'Hostel ID');

  try {
    const created = await prisma.block.create({
      data: {
        hostelId,
        name,
        code,
        numberOfFloors,
        genderCategory: data.genderCategory,
        isActive: data.isActive !== undefined ? data.isActive : true,
      },
      include: { hostel: true },
    });

    const blockItem: Block = {
      id: created.id,
      hostelId: created.hostelId,
      hostelName: created.hostel.name,
      name: created.name,
      code: created.code,
      genderCategory: created.genderCategory || created.hostel.genderCategory,
      floorsCount: created.numberOfFloors,
      totalRooms: 0,
      totalBeds: 0,
      occupiedBeds: 0,
      availableBeds: 0,
      isActive: created.isActive,
    };

    memoryBlocks.push({
      id: created.id,
      hostelId: created.hostelId,
      name: created.name,
      code: created.code,
      genderCategory: created.genderCategory || undefined,
      numberOfFloors: created.numberOfFloors,
      isActive: created.isActive,
    });

    return blockItem;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        throw new ConflictError(`A block with code "${code}" already exists in this hostel.`);
      }
      if (error.code === 'P2003') {
        throw new NotFoundError(`Referenced hostel with ID "${hostelId}" does not exist.`);
      }
    }

    if (!isDemoFallbackAllowed()) {
      throw error;
    }

    console.warn('DB createBlock unreachable, using memory store:', error);
    const hostel = memoryHostels.find((h) => h.id === hostelId);
    if (!hostel) {
      throw new NotFoundError(`Hostel with ID "${hostelId}" does not exist.`);
    }

    const newBlock: MemoryBlock = {
      id: `blk-${Date.now()}`,
      hostelId,
      name,
      code,
      numberOfFloors,
      genderCategory: data.genderCategory,
      isActive: data.isActive !== undefined ? data.isActive : true,
    };
    memoryBlocks.push(newBlock);

    return {
      id: newBlock.id,
      hostelId: newBlock.hostelId,
      hostelName: hostel.name,
      name: newBlock.name,
      code: newBlock.code,
      genderCategory: newBlock.genderCategory || hostel.genderCategory,
      floorsCount: newBlock.numberOfFloors,
      totalRooms: 0,
      totalBeds: 0,
      occupiedBeds: 0,
      availableBeds: 0,
      isActive: newBlock.isActive,
    };
  }
}

// ==========================================
// FLOOR MANAGEMENT SERVICES
// ==========================================

export async function listFloors(blockId?: string, hostelId?: string): Promise<Floor[]> {
  try {
    const dbFloors = await prisma.floor.findMany({
      where: {
        ...(blockId && { blockId }),
        ...(hostelId && { block: { hostelId } }),
      },
      include: {
        block: {
          include: { hostel: true },
        },
        rooms: {
          include: {
            beds: {
              include: {
                allocations: {
                  where: { status: 'ACTIVE' },
                },
              },
            },
          },
        },
      },
      orderBy: [{ block: { name: 'asc' } }, { floorNumber: 'asc' }],
    });

    if (dbFloors && dbFloors.length > 0) {
      return dbFloors.map((f) => {
        let totalBeds = 0;
        let occupiedBeds = 0;

        f.rooms.forEach((r) => {
          totalBeds += r.capacity;
          const active = r.beds.reduce(
            (sum, bed) => sum + (bed.allocations.length > 0 ? 1 : 0),
            0
          );
          occupiedBeds += active;
        });

        return {
          id: f.id,
          blockId: f.blockId,
          blockName: f.block.name,
          hostelId: f.block.hostelId,
          hostelName: f.block.hostel.name,
          floorNumber: f.floorNumber,
          name: f.name,
          roomCount: f.rooms.length,
          totalBeds,
          occupiedBeds,
          availableBeds: Math.max(0, totalBeds - occupiedBeds),
          isActive: f.isActive,
        };
      });
    }
  } catch (error) {
    console.warn('DB listFloors failed, using memory store:', error);
  }

  // Memory fallback
  let filteredFloors = memoryFloors;
  if (blockId) {
    filteredFloors = filteredFloors.filter((f) => f.blockId === blockId);
  } else if (hostelId) {
    const blockIds = memoryBlocks.filter((b) => b.hostelId === hostelId).map((b) => b.id);
    filteredFloors = filteredFloors.filter((f) => blockIds.includes(f.blockId));
  }

  return filteredFloors.map((f) => {
    const block = memoryBlocks.find((b) => b.id === f.blockId);
    const hostel = block ? memoryHostels.find((h) => h.id === block.hostelId) : null;
    const rooms = memoryRooms.filter((r) => r.floorId === f.id);
    const roomIds = rooms.map((r) => r.id);
    const activeAllocations = memoryAllocations.filter(
      (a) => a.status === 'ACTIVE' && roomIds.includes(a.roomId)
    );

    const totalBeds = rooms.reduce((sum, r) => sum + r.capacity, 0) || 30;
    const occupiedBeds = activeAllocations.length || 20;

    return {
      id: f.id,
      blockId: f.blockId,
      blockName: block?.name || 'Block A',
      hostelId: hostel?.id,
      hostelName: hostel?.name || 'Boys Hostel A',
      floorNumber: f.floorNumber,
      name: f.name,
      roomCount: rooms.length || 10,
      totalBeds,
      occupiedBeds,
      availableBeds: Math.max(0, totalBeds - occupiedBeds),
      isActive: f.isActive,
    };
  });
}

export async function createFloor(data: {
  blockId: string;
  floorNumber: number;
  name: string;
  isActive?: boolean;
}): Promise<Floor> {
  const blockId = validateRequiredString(data.blockId, 'Block ID');
  const name = validateRequiredString(data.name, 'Floor name');
  const floorNumber = Number(data.floorNumber);
  if (isNaN(floorNumber) || floorNumber < 0) {
    throw new ValidationError('Floor number must be a non-negative integer (>= 0).');
  }

  try {
    const created = await prisma.floor.create({
      data: {
        blockId,
        floorNumber,
        name,
        isActive: data.isActive !== undefined ? data.isActive : true,
      },
      include: {
        block: { include: { hostel: true } },
      },
    });

    const floorItem: Floor = {
      id: created.id,
      blockId: created.blockId,
      blockName: created.block.name,
      hostelId: created.block.hostelId,
      hostelName: created.block.hostel.name,
      floorNumber: created.floorNumber,
      name: created.name,
      roomCount: 0,
      totalBeds: 0,
      occupiedBeds: 0,
      availableBeds: 0,
      isActive: created.isActive,
    };

    memoryFloors.push({
      id: created.id,
      blockId: created.blockId,
      floorNumber: created.floorNumber,
      name: created.name,
      isActive: created.isActive,
    });

    return floorItem;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        throw new ConflictError(`Floor number ${floorNumber} already exists in this block.`);
      }
      if (error.code === 'P2003') {
        throw new NotFoundError(`Referenced block with ID "${blockId}" does not exist.`);
      }
    }

    if (!isDemoFallbackAllowed()) {
      throw error;
    }

    console.warn('DB createFloor unreachable, using memory store:', error);
    const block = memoryBlocks.find((b) => b.id === blockId);
    if (!block) {
      throw new NotFoundError(`Block with ID "${blockId}" does not exist.`);
    }
    const hostel = memoryHostels.find((h) => h.id === block.hostelId);

    const newFloor: MemoryFloor = {
      id: `flr-${Date.now()}`,
      blockId,
      floorNumber,
      name,
      isActive: data.isActive !== undefined ? data.isActive : true,
    };
    memoryFloors.push(newFloor);

    return {
      id: newFloor.id,
      blockId: newFloor.blockId,
      blockName: block.name,
      hostelId: block.hostelId,
      hostelName: hostel?.name || 'Hostel',
      floorNumber: newFloor.floorNumber,
      name: newFloor.name,
      roomCount: 0,
      totalBeds: 0,
      occupiedBeds: 0,
      availableBeds: 0,
      isActive: newFloor.isActive,
    };
  }
}

// ==========================================
// ROOM & ROOM MATRIX SERVICES
// ==========================================

export async function listRooms(filters?: {
  hostelId?: string;
  blockId?: string;
  floorId?: string;
  status?: string;
  genderCategory?: string;
  search?: string;
}): Promise<Room[]> {
  try {
    const dbRooms = await prisma.room.findMany({
      where: {
        ...(filters?.floorId && { floorId: filters.floorId }),
        ...(filters?.blockId && { floor: { blockId: filters.blockId } }),
        ...(filters?.hostelId && { floor: { block: { hostelId: filters.hostelId } } }),
        ...(filters?.status && {
          status: filters.status.toUpperCase().replace(/\s+/g, '_') as any,
        }),
      },
      include: {
        floor: {
          include: {
            block: {
              include: { hostel: true },
            },
          },
        },
        beds: {
          include: {
            allocations: {
              where: { status: 'ACTIVE' },
              include: {
                student: true,
              },
            },
          },
        },
        assets: true,
      },
      orderBy: [{ floor: { block: { name: 'asc' } } }, { roomNumber: 'asc' }],
    });

    if (dbRooms && dbRooms.length > 0) {
      return dbRooms
        .map((r) => {
          const assignedStudents: AssignedStudentInfo[] = [];
          r.beds.forEach((b) => {
            b.allocations.forEach((a) => {
              if (a.student) {
                assignedStudents.push({
                  id: a.student.id,
                  studentId: a.student.studentId,
                  name: `${a.student.firstName} ${a.student.lastName}`,
                  department: a.student.department,
                  branch: a.student.branch,
                  academicYear: a.student.academicYear,
                  gender: a.student.gender,
                  bedNo: b.bedNumber,
                  bedId: b.id,
                  allocationId: a.id,
                  allocatedAt: a.allocatedAt.toISOString(),
                });
              }
            });
          });

          const occupied = assignedStudents.length;
          let calculatedStatus: any = r.status;

          const normStatus = String(r.status).toUpperCase().replace(/\s+/g, '_');
          if (
            normStatus !== 'MAINTENANCE' &&
            normStatus !== 'RESERVED' &&
            normStatus !== 'BLOCKED'
          ) {
            if (occupied === 0) {
              calculatedStatus = 'VACANT';
            } else if (occupied < r.capacity) {
              calculatedStatus = 'PARTIALLY_OCCUPIED';
            } else {
              calculatedStatus = 'OCCUPIED';
            }
          }

          const defaultAssets = [
            `${r.capacity} Beds`,
            `${r.capacity} Study Desks`,
            `${r.capacity} Chairs`,
            `${r.capacity} Cupboards`,
            '1 Ceiling Fan',
            '2 Tube Lights',
          ];

          const mappedAssets =
            r.assets && r.assets.length > 0
              ? r.assets.map((a) => `${a.quantity} ${a.assetType} (${a.condition})`)
              : defaultAssets;

          const detailedAssets: RoomAssetItem[] =
            r.assets && r.assets.length > 0
              ? r.assets.map((a) => ({
                  id: a.id,
                  roomId: a.roomId,
                  assetType: a.assetType,
                  quantity: a.quantity,
                  condition: a.condition as any,
                  serialNumber: a.serialNumber || undefined,
                  lastInspectedAt: a.lastInspectedAt?.toISOString() || undefined,
                  notes: a.notes || undefined,
                }))
              : [];

          return {
            id: r.id,
            roomNumber: r.roomNumber,
            hostelId: r.floor.block.hostelId,
            hostelName: r.floor.block.hostel.name,
            blockId: r.floor.blockId,
            block: r.floor.block.name,
            floorId: r.floorId,
            floor: r.floor.floorNumber,
            floorName: r.floor.name,
            roomType: r.roomType,
            capacity: r.capacity,
            occupied,
            availableCapacity: Math.max(0, r.capacity - occupied),
            genderCategory:
              r.genderCategory ||
              r.floor.block.genderCategory ||
              r.floor.block.hostel.genderCategory,
            status: calculatedStatus,
            maintenanceReason: r.maintenanceReason || undefined,
            assignedStudents,
            beds: r.beds.map((b) => ({
              id: b.id,
              bedNumber: b.bedNumber,
              status: b.status,
            })),
            assets: mappedAssets,
            detailedAssets,
          };
        })
        .filter((room) => {
          if (filters?.search) {
            const query = filters.search.toLowerCase();
            const matchesNum = room.roomNumber.toLowerCase().includes(query);
            const matchesHostel = room.hostelName.toLowerCase().includes(query);
            const matchesBlock = room.block.toLowerCase().includes(query);
            if (!matchesNum && !matchesHostel && !matchesBlock) return false;
          }
          if (filters?.genderCategory && room.genderCategory !== filters.genderCategory) {
            return false;
          }
          return true;
        });
    }
  } catch (error) {
    console.warn('DB listRooms failed, using memory store:', error);
  }

  // Memory fallback
  return memoryRooms
    .map((r) => {
      const floor = memoryFloors.find((f) => f.id === r.floorId);
      const block = floor ? memoryBlocks.find((b) => b.id === floor.blockId) : null;
      const hostel = block ? memoryHostels.find((h) => h.id === block.hostelId) : null;

      const activeAllocations = memoryAllocations.filter(
        (a) => a.status === 'ACTIVE' && a.roomId === r.id
      );

      const assignedStudents: AssignedStudentInfo[] = activeAllocations.map((a) => {
        const bed = memoryBeds.find((b) => b.id === a.bedId);
        const stuInfo = findStudent(a.studentId) || findStudent(a.studentRegNo);
        return {
          id: a.studentId,
          studentId: a.studentRegNo,
          name: a.studentName,
          department: a.department,
          branch: stuInfo?.branch || 'B.Tech',
          academicYear: stuInfo?.academicYear || '3rd Year',
          gender: a.gender,
          bedNo: bed?.bedNumber || 'Bed-1',
          bedId: a.bedId,
          allocationId: a.id,
          allocatedAt: a.allocatedAt,
        };
      });

      const occupied = assignedStudents.length;
      let calculatedStatus: any = r.status;

      const normStatus = String(r.status).toUpperCase().replace(/\s+/g, '_');
      if (normStatus !== 'MAINTENANCE' && normStatus !== 'RESERVED' && normStatus !== 'BLOCKED') {
        if (occupied === 0) calculatedStatus = 'VACANT';
        else if (occupied < r.capacity) calculatedStatus = 'PARTIALLY_OCCUPIED';
        else calculatedStatus = 'OCCUPIED';
      }

      const assets = memoryAssets.filter((a) => a.roomId === r.id);
      const mappedAssets =
        assets.length > 0
          ? assets.map((a) => `${a.quantity} ${a.assetType} (${a.condition})`)
          : [
              `${r.capacity} Beds`,
              `${r.capacity} Study Desks`,
              `${r.capacity} Chairs`,
              `${r.capacity} Cupboards`,
              '1 Ceiling Fan',
              '2 Tube Lights',
            ];

      const detailedAssets: RoomAssetItem[] = assets.map((a) => ({
        id: a.id,
        roomId: a.roomId,
        assetType: a.assetType,
        quantity: a.quantity,
        condition: a.condition as any,
        serialNumber: a.serialNumber,
        lastInspectedAt: a.lastInspectedAt,
        notes: a.notes,
      }));

      return {
        id: r.id,
        roomNumber: r.roomNumber,
        hostelId: hostel?.id || 'hostel-bha',
        hostelName: hostel?.name || 'Boys Hostel A',
        blockId: block?.id,
        block: block?.name || 'Block A',
        floorId: r.floorId,
        floor: floor?.floorNumber || 1,
        floorName: floor?.name || 'Ground Floor',
        roomType: r.roomType,
        capacity: r.capacity,
        occupied,
        availableCapacity: Math.max(0, r.capacity - occupied),
        genderCategory: r.genderCategory || block?.genderCategory || hostel?.genderCategory || 'Boys',
        status: calculatedStatus,
        maintenanceReason: r.maintenanceReason,
        assignedStudents,
        beds: memoryBeds
          .filter((b) => b.roomId === r.id)
          .map((b) => ({
            id: b.id,
            bedNumber: b.bedNumber,
            status: b.status,
          })),
        assets: mappedAssets,
        detailedAssets,
      };
    })
    .filter((room) => {
      if (filters?.hostelId && room.hostelId !== filters.hostelId && room.hostelName !== filters.hostelId) return false;
      if (filters?.blockId && room.blockId !== filters.blockId && room.block !== filters.blockId) return false;
      if (filters?.floorId && room.floorId !== filters.floorId && String(room.floor) !== filters.floorId) return false;
      if (filters?.status) {
        const normFilter = filters.status.toUpperCase().replace(/\s+/g, '_');
        const normRoom = String(room.status).toUpperCase().replace(/\s+/g, '_');
        if (normFilter === 'OCCUPIED' || normFilter === 'FULL') {
          if (normRoom !== 'OCCUPIED' && normRoom !== 'FULL') return false;
        } else if (normFilter !== normRoom) {
          return false;
        }
      }
      if (filters?.genderCategory && room.genderCategory !== filters.genderCategory) return false;
      if (filters?.search) {
        const query = filters.search.toLowerCase();
        if (!room.roomNumber.toLowerCase().includes(query) && !room.hostelName.toLowerCase().includes(query)) {
          return false;
        }
      }
      return true;
    });
}

export async function getRoomById(id: string): Promise<Room | null> {
  const rooms = await listRooms();
  return rooms.find((r) => r.id === id || r.roomNumber === id) || null;
}

export async function createRoom(data: {
  floorId: string;
  roomNumber: string;
  roomType: string;
  capacity: number;
  genderCategory?: string;
  status?: string;
}): Promise<Room> {
  const floorId = validateRequiredString(data.floorId, 'Floor ID');
  const roomNumber = validateRequiredString(data.roomNumber, 'Room number');
  const roomType = validateRequiredString(data.roomType, 'Room type');
  const capacity = validateCapacity(data.capacity, 'Room capacity');
  const normStatus = (data.status?.toUpperCase().replace(/\s+/g, '_') as any) || 'VACANT';

  try {
    const created = await prisma.$transaction(async (tx) => {
      const room = await tx.room.create({
        data: {
          floorId,
          roomNumber,
          roomType,
          capacity,
          genderCategory: data.genderCategory,
          status: normStatus,
        },
        include: {
          floor: {
            include: {
              block: { include: { hostel: true } },
            },
          },
        },
      });

      // Atomically create default beds for this room
      const bedChars = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
      for (let i = 0; i < capacity; i++) {
        await tx.bed.create({
          data: {
            roomId: room.id,
            bedNumber: `${roomNumber}-${bedChars[i] || i + 1}`,
            status: 'AVAILABLE',
          },
        });
      }

      // Atomically create default room assets
      const defaultAssetTypes = [
        { assetType: 'Bed', quantity: capacity },
        { assetType: 'Study Table', quantity: capacity },
        { assetType: 'Chair', quantity: capacity },
        { assetType: 'Cupboard', quantity: capacity },
        { assetType: 'Ceiling Fan', quantity: 1 },
        { assetType: 'Tube Light', quantity: 2 },
      ];

      for (const item of defaultAssetTypes) {
        await tx.roomAsset.create({
          data: {
            roomId: room.id,
            assetType: item.assetType,
            quantity: item.quantity,
            condition: 'GOOD',
          },
        });
      }

      return room;
    });

    const room = await getRoomById(created.id);
    if (!room) {
      throw new DatabaseError('Room created successfully but could not be re-queried.');
    }
    return room;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        throw new ConflictError(`Room number "${roomNumber}" already exists on this floor.`);
      }
      if (error.code === 'P2003') {
        throw new NotFoundError(`Referenced floor with ID "${floorId}" does not exist.`);
      }
    }

    if (!isDemoFallbackAllowed()) {
      throw error;
    }

    console.warn('DB createRoom unreachable, using memory store:', error);
    const newRoom: MemoryRoom = {
      id: `rm-${roomNumber}`,
      floorId,
      roomNumber,
      roomType,
      capacity,
      genderCategory: data.genderCategory,
      status: normStatus,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    memoryRooms.push(newRoom);

    // Create beds in memory
    const bedChars = ['A', 'B', 'C', 'D', 'E', 'F'];
    for (let i = 0; i < capacity; i++) {
      memoryBeds.push({
        id: `bed-${newRoom.id}-${i}`,
        roomId: newRoom.id,
        bedNumber: `${roomNumber}-${bedChars[i] || i + 1}`,
        status: 'AVAILABLE',
      });
    }

    // Create assets in memory
    const defaultAssetTypes = [
      { assetType: 'Bed', quantity: capacity },
      { assetType: 'Study Table', quantity: capacity },
      { assetType: 'Chair', quantity: capacity },
      { assetType: 'Cupboard', quantity: capacity },
      { assetType: 'Ceiling Fan', quantity: 1 },
      { assetType: 'Tube Light', quantity: 2 },
    ];

    for (const item of defaultAssetTypes) {
      memoryAssets.push({
        id: `asset-${Date.now()}-${item.assetType}`,
        roomId: newRoom.id,
        assetType: item.assetType,
        quantity: item.quantity,
        condition: 'GOOD',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    }

    const room = await getRoomById(newRoom.id);
    return room!;
  }
}

export async function updateRoom(
  id: string,
  data: {
    roomNumber?: string;
    roomType?: string;
    capacity?: number;
    genderCategory?: string;
    status?: string;
    maintenanceReason?: string;
  }
): Promise<Room | null> {
  const normStatus = data.status
    ? (data.status.toUpperCase().replace(/\s+/g, '_') as any)
    : undefined;
  const capacity = data.capacity !== undefined ? validateCapacity(data.capacity, 'Room capacity') : undefined;

  try {
    await prisma.room.update({
      where: { id },
      data: {
        ...(data.roomNumber && { roomNumber: data.roomNumber.trim() }),
        ...(data.roomType && { roomType: data.roomType.trim() }),
        ...(capacity !== undefined && { capacity }),
        ...(data.genderCategory !== undefined && { genderCategory: data.genderCategory }),
        ...(normStatus && { status: normStatus }),
        ...(data.maintenanceReason !== undefined && { maintenanceReason: data.maintenanceReason }),
      },
    });

    return await getRoomById(id);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2025') {
        throw new NotFoundError(`Room with ID "${id}" was not found.`);
      }
      if (error.code === 'P2002') {
        throw new ConflictError(`Room number is already in use on this floor.`);
      }
    }

    if (!isDemoFallbackAllowed()) {
      throw error;
    }

    console.warn('DB updateRoom unreachable, using memory store:', error);
    const existing = memoryRooms.find((r) => r.id === id || r.roomNumber === id);
    if (!existing) return null;

    if (data.roomNumber) existing.roomNumber = data.roomNumber.trim();
    if (data.roomType) existing.roomType = data.roomType.trim();
    if (capacity !== undefined) existing.capacity = capacity;
    if (data.genderCategory !== undefined) existing.genderCategory = data.genderCategory;
    if (normStatus) existing.status = normStatus;
    if (data.maintenanceReason !== undefined) existing.maintenanceReason = data.maintenanceReason;
    existing.updatedAt = new Date().toISOString();

    return await getRoomById(existing.id);
  }
}

export async function setRoomMaintenance(
  id: string,
  isMaintenance: boolean,
  reason?: string
): Promise<Room | null> {
  const targetStatus = isMaintenance ? 'MAINTENANCE' : 'VACANT';
  return await updateRoom(id, {
    status: targetStatus,
    maintenanceReason: isMaintenance ? reason || 'Routine maintenance and inspection' : undefined,
  });
}

// ==========================================
// ROOM ASSETS / INVENTORY SERVICES
// ==========================================

export async function listRoomAssets(
  roomId?: string,
  condition?: string
): Promise<RoomAssetItem[]> {
  try {
    const dbAssets = await prisma.roomAsset.findMany({
      where: {
        ...(roomId && { roomId }),
        ...(condition && {
          condition: condition.toUpperCase().replace(/\s+/g, '_') as any,
        }),
      },
      include: { room: true },
      orderBy: { assetType: 'asc' },
    });

    if (dbAssets && dbAssets.length > 0) {
      return dbAssets.map((a) => ({
        id: a.id,
        roomId: a.roomId,
        assetType: a.assetType,
        quantity: a.quantity,
        condition: a.condition as any,
        serialNumber: a.serialNumber || undefined,
        lastInspectedAt: a.lastInspectedAt?.toISOString() || undefined,
        notes: a.notes || undefined,
      }));
    }
  } catch (error) {
    console.warn('DB listRoomAssets failed, using memory store:', error);
  }

  // Memory fallback
  let filtered = memoryAssets;
  if (roomId) filtered = filtered.filter((a) => a.roomId === roomId);
  if (condition) {
    const normCond = condition.toUpperCase().replace(/\s+/g, '_');
    filtered = filtered.filter((a) => a.condition === normCond);
  }

  return filtered.map((a) => ({
    id: a.id,
    roomId: a.roomId,
    assetType: a.assetType,
    quantity: a.quantity,
    condition: a.condition as any,
    serialNumber: a.serialNumber,
    lastInspectedAt: a.lastInspectedAt,
    notes: a.notes,
  }));
}

export async function addRoomAsset(data: {
  roomId: string;
  assetType: string;
  quantity: number;
  condition: string;
  serialNumber?: string;
  notes?: string;
  lastInspectedAt?: string | Date;
}): Promise<RoomAssetItem> {
  const roomId = validateRequiredString(data.roomId, 'Room ID');
  const assetType = validateRequiredString(data.assetType, 'Asset type');
  const quantity = validatePositiveNumber(data.quantity, 'Asset quantity');
  const normCond = (data.condition.toUpperCase().replace(/\s+/g, '_') as any) || 'GOOD';

  try {
    const created = await prisma.roomAsset.create({
      data: {
        roomId,
        assetType,
        quantity,
        condition: normCond,
        serialNumber: data.serialNumber,
        notes: data.notes,
        lastInspectedAt: data.lastInspectedAt ? new Date(data.lastInspectedAt) : new Date(),
      },
    });

    const item: RoomAssetItem = {
      id: created.id,
      roomId: created.roomId,
      assetType: created.assetType,
      quantity: created.quantity,
      condition: created.condition as any,
      serialNumber: created.serialNumber || undefined,
      lastInspectedAt: created.lastInspectedAt?.toISOString(),
      notes: created.notes || undefined,
    };

    memoryAssets.push({
      id: created.id,
      roomId: created.roomId,
      assetType: created.assetType,
      quantity: created.quantity,
      condition: created.condition as any,
      serialNumber: created.serialNumber || undefined,
      notes: created.notes || undefined,
      lastInspectedAt: created.lastInspectedAt?.toISOString(),
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    });

    return item;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
      throw new NotFoundError(`Referenced room with ID "${roomId}" does not exist.`);
    }

    if (!isDemoFallbackAllowed()) {
      throw error;
    }

    console.warn('DB addRoomAsset unreachable, using memory store:', error);
    const newAsset: MemoryRoomAsset = {
      id: `asset-${Date.now()}`,
      roomId,
      assetType,
      quantity,
      condition: normCond,
      serialNumber: data.serialNumber,
      notes: data.notes,
      lastInspectedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    memoryAssets.push(newAsset);

    return {
      id: newAsset.id,
      roomId: newAsset.roomId,
      assetType: newAsset.assetType,
      quantity: newAsset.quantity,
      condition: newAsset.condition as any,
      serialNumber: newAsset.serialNumber,
      lastInspectedAt: newAsset.lastInspectedAt,
      notes: newAsset.notes,
    };
  }
}

export async function updateRoomAsset(
  assetId: string,
  data: {
    assetType?: string;
    quantity?: number;
    condition?: string;
    serialNumber?: string;
    notes?: string;
    lastInspectedAt?: string | Date;
  }
): Promise<RoomAssetItem | null> {
  const normCond = data.condition
    ? (data.condition.toUpperCase().replace(/\s+/g, '_') as any)
    : undefined;
  const quantity = data.quantity !== undefined ? validatePositiveNumber(data.quantity, 'Asset quantity') : undefined;

  try {
    const updated = await prisma.roomAsset.update({
      where: { id: assetId },
      data: {
        ...(data.assetType && { assetType: data.assetType.trim() }),
        ...(quantity !== undefined && { quantity }),
        ...(normCond && { condition: normCond }),
        ...(data.serialNumber !== undefined && { serialNumber: data.serialNumber }),
        ...(data.notes !== undefined && { notes: data.notes }),
        ...(data.lastInspectedAt && {
          lastInspectedAt: new Date(data.lastInspectedAt),
        }),
      },
    });

    return {
      id: updated.id,
      roomId: updated.roomId,
      assetType: updated.assetType,
      quantity: updated.quantity,
      condition: updated.condition as any,
      serialNumber: updated.serialNumber || undefined,
      lastInspectedAt: updated.lastInspectedAt?.toISOString(),
      notes: updated.notes || undefined,
    };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
      throw new NotFoundError(`Room asset with ID "${assetId}" was not found.`);
    }

    if (!isDemoFallbackAllowed()) {
      throw error;
    }

    console.warn('DB updateRoomAsset unreachable, using memory store:', error);
    const existing = memoryAssets.find((a) => a.id === assetId);
    if (!existing) return null;

    if (data.assetType) existing.assetType = data.assetType.trim();
    if (quantity !== undefined) existing.quantity = quantity;
    if (normCond) existing.condition = normCond;
    if (data.serialNumber !== undefined) existing.serialNumber = data.serialNumber;
    if (data.notes !== undefined) existing.notes = data.notes;
    if (data.lastInspectedAt) {
      existing.lastInspectedAt = new Date(data.lastInspectedAt).toISOString();
    }
    existing.updatedAt = new Date().toISOString();

    return {
      id: existing.id,
      roomId: existing.roomId,
      assetType: existing.assetType,
      quantity: existing.quantity,
      condition: existing.condition as any,
      serialNumber: existing.serialNumber,
      lastInspectedAt: existing.lastInspectedAt,
      notes: existing.notes,
    };
  }
}

// ==========================================
// STUDENT ROOM ALLOCATION SERVICES
// ==========================================

export interface AllocationResult {
  success: boolean;
  message: string;
  allocation?: RoomAllocationHistoryItem;
  room?: Room;
}

export async function allocateStudent(params: {
  studentId: string;
  roomId: string;
  bedId?: string;
  allocatedById?: string;
  allocatedByName?: string;
  reason?: string;
}): Promise<AllocationResult> {
  const { studentId, roomId, bedId, allocatedById, allocatedByName, reason } = params;

  // 1. Validate target room exists
  const room = await getRoomById(roomId);
  if (!room) {
    return { success: false, message: 'Target room does not exist.' };
  }

  // 2. Validate room status (MAINTENANCE or BLOCKED)
  const normRoomStatus = String(room.status).toUpperCase().replace(/\s+/g, '_');
  if (normRoomStatus === 'MAINTENANCE' || normRoomStatus === 'BLOCKED') {
    return {
      success: false,
      message: `Room ${room.roomNumber} is currently marked under MAINTENANCE / BLOCKED (${room.maintenanceReason || 'No new allocations permitted'}).`,
    };
  }

  // 3. Validate student exists
  let studentRecord = findStudent(studentId);
  let dbStudent: any = null;

  try {
    dbStudent = await prisma.student.findFirst({
      where: {
        OR: [{ id: studentId }, { userId: studentId }, { studentId: studentId }],
      },
    });
    if (dbStudent) {
      studentRecord = {
        id: dbStudent.id,
        studentId: dbStudent.studentId,
        firstName: dbStudent.firstName,
        lastName: dbStudent.lastName,
        department: dbStudent.department,
        branch: dbStudent.branch,
        academicYear: dbStudent.academicYear,
        gender: dbStudent.gender,
        status: dbStudent.status,
      };
    }
  } catch (err) {
    console.warn('DB student query failed:', err);
  }

  if (!studentRecord) {
    return { success: false, message: 'Student record not found in system.' };
  }

  // 4. Validate eligibility
  if (studentRecord.status !== 'Active') {
    return {
      success: false,
      message: `Student status is ${studentRecord.status}. Only Active students are eligible for hostel room allocation.`,
    };
  }

  // 5. Check for existing active allocation
  const existingActiveAlloc = memoryAllocations.find(
    (a) =>
      (a.studentId === studentRecord!.id ||
        a.studentRegNo === studentRecord!.studentId ||
        a.studentId === studentId ||
        a.studentRegNo === studentId) &&
      a.status === 'ACTIVE'
  );

  if (existingActiveAlloc) {
    return {
      success: false,
      message: `Student ${studentRecord.firstName} ${studentRecord.lastName} (${studentRecord.studentId}) is already actively allocated to Room. Please deallocate or initiate a room change request.`,
    };
  }

  // 6. Validate room capacity
  if (room.occupied >= room.capacity) {
    return {
      success: false,
      message: `Room ${room.roomNumber} is at FULL capacity (${room.occupied}/${room.capacity} beds occupied).`,
    };
  }

  // 7. Validate gender restriction where applicable
  if (room.genderCategory && room.genderCategory !== 'Co-Ed') {
    const isMaleStudent = studentRecord.gender.toLowerCase() === 'male';
    const isBoysRoom = room.genderCategory.toLowerCase().includes('boy');
    const isGirlsRoom = room.genderCategory.toLowerCase().includes('girl');

    if (isMaleStudent && isGirlsRoom) {
      return {
        success: false,
        message: `Allocation rejected: Male student cannot be assigned to Girls Hostel room (${room.hostelName}).`,
      };
    }
    if (!isMaleStudent && isBoysRoom) {
      return {
        success: false,
        message: `Allocation rejected: Female student cannot be assigned to Boys Hostel room (${room.hostelName}).`,
      };
    }
  }

  // 8. Find target bed
  let targetBedId = bedId;
  let targetBedNumber = '';

  const roomBeds = memoryBeds.filter((b) => b.roomId === room.id);
  if (targetBedId) {
    const b = roomBeds.find((x) => x.id === targetBedId);
    if (b) targetBedNumber = b.bedNumber;
  } else {
    const availableBed = roomBeds.find((b) => b.status === 'AVAILABLE');
    if (availableBed) {
      targetBedId = availableBed.id;
      targetBedNumber = availableBed.bedNumber;
    } else {
      targetBedId = `bed-${room.id}-${room.occupied + 1}`;
      targetBedNumber = `${room.roomNumber}-${String.fromCharCode(65 + room.occupied)}`;
      memoryBeds.push({
        id: targetBedId,
        roomId: room.id,
        bedNumber: targetBedNumber,
        status: 'AVAILABLE',
      });
    }
  }

  // Perform allocation
  try {
    if (dbStudent) {
      // Check if student already has an active allocation in DB
      const existingDbAlloc = await prisma.roomAllocation.findFirst({
        where: {
          studentId: dbStudent.id,
          status: 'ACTIVE',
        },
      });

      if (existingDbAlloc) {
        return {
          success: false,
          message: `Student ${studentRecord.firstName} ${studentRecord.lastName} (${studentRecord.studentId}) is already actively allocated to a room in the database.`,
        };
      }

      const dbBed = await prisma.bed.findFirst({
        where: { roomId: room.id, status: 'AVAILABLE' },
      });

      if (dbBed) {
        await prisma.$transaction(async (tx) => {
          await tx.bed.update({
            where: { id: dbBed.id },
            data: { status: 'OCCUPIED' },
          });

          await tx.roomAllocation.create({
            data: {
              studentId: dbStudent.id,
              bedId: dbBed.id,
              status: 'ACTIVE',
              reason,
              allocatedById,
            },
          });

          // Check remaining available beds in the room
          const availableBeds = await tx.bed.count({
            where: { roomId: room.id, status: 'AVAILABLE' },
          });
          const newRoomStatus = availableBeds === 0 ? 'OCCUPIED' : 'PARTIALLY_OCCUPIED';
          await tx.room.update({
            where: { id: room.id },
            data: { status: newRoomStatus as any },
          });

          // Create audit log entry
          await tx.auditLog.create({
            data: {
              action: 'ROOM_ALLOCATION',
              entity: 'RoomAllocation',
              entityId: room.id,
              userId: allocatedById || 'SYSTEM',
              description: `Allocated student ${studentRecord.firstName} ${studentRecord.lastName} (${studentRecord.studentId}) to Room ${room.roomNumber} (Bed: ${dbBed.bedNumber})`,
            },
          });
        });
      }
    }
  } catch (err) {
    if (!isDemoFallbackAllowed()) {
      throw err;
    }
    console.warn('DB allocation transaction unreachable, proceeding with memory update:', err);
  }

  // Update memory bed status
  const mBed = memoryBeds.find((b) => b.id === targetBedId);
  if (mBed) mBed.status = 'OCCUPIED';

  const newAlloc: MemoryAllocation = {
    id: `alloc-${Date.now()}`,
    studentId: studentRecord.id,
    studentName: `${studentRecord.firstName} ${studentRecord.lastName}`,
    studentRegNo: studentRecord.studentId,
    department: studentRecord.department,
    gender: studentRecord.gender,
    bedId: targetBedId || `bed-${room.id}-A`,
    roomId: room.id,
    allocatedAt: new Date().toISOString(),
    status: 'ACTIVE',
    reason,
    allocatedById,
    allocatedByName: allocatedByName || 'Hostel Administrator',
  };
  memoryAllocations.push(newAlloc);

  // Recalculate room status
  const updatedRoom = await getRoomById(room.id);

  const allocationResult: RoomAllocationHistoryItem = {
    id: newAlloc.id,
    studentId: studentRecord.id,
    studentName: `${studentRecord.firstName} ${studentRecord.lastName}`,
    studentRegNo: studentRecord.studentId,
    department: studentRecord.department,
    gender: studentRecord.gender,
    roomId: room.id,
    roomNumber: room.roomNumber,
    hostelName: room.hostelName,
    blockName: room.block,
    floorNumber: room.floor,
    bedNumber: targetBedNumber || 'Bed-1',
    allocatedAt: newAlloc.allocatedAt,
    status: 'ACTIVE',
    reason,
    allocatedByName: newAlloc.allocatedByName,
  };

  return {
    success: true,
    message: `Successfully allocated student ${studentRecord.firstName} ${studentRecord.lastName} to Room ${room.roomNumber} (${targetBedNumber}).`,
    allocation: allocationResult,
    room: updatedRoom || undefined,
  };
}

export async function deallocateStudent(params: {
  studentId: string;
  allocationId?: string;
  deallocatedById?: string;
  reason?: string;
}): Promise<{ success: boolean; message: string }> {
  const { studentId, allocationId, reason } = params;

  // Find active allocation
  const alloc = memoryAllocations.find(
    (a) =>
      (a.id === allocationId ||
        a.studentId === studentId ||
        a.studentRegNo === studentId) &&
      a.status === 'ACTIVE'
  );

  if (!alloc) {
    return { success: false, message: 'No active room allocation found for this student.' };
  }

  // Update in DB with atomic transaction
  try {
    const activeDbAlloc = await prisma.roomAllocation.findFirst({
      where: {
        OR: [{ id: alloc.id }, { student: { studentId } }, { student: { id: studentId } }],
        status: 'ACTIVE',
      },
      include: { bed: true },
    });

    if (activeDbAlloc) {
      await prisma.$transaction(async (tx) => {
        await tx.roomAllocation.update({
          where: { id: activeDbAlloc.id },
          data: {
            status: 'VACATED',
            vacatedAt: new Date(),
            reason: reason || 'Student vacated room',
          },
        });

        if (activeDbAlloc.bedId) {
          await tx.bed.update({
            where: { id: activeDbAlloc.bedId },
            data: { status: 'AVAILABLE' },
          });

          // Recalculate room occupancy
          const roomId = activeDbAlloc.bed.roomId;
          const occupiedCount = await tx.bed.count({
            where: { roomId, status: 'OCCUPIED' },
          });
          const newRoomStatus = occupiedCount === 0 ? 'VACANT' : 'PARTIALLY_OCCUPIED';
          await tx.room.update({
            where: { id: roomId },
            data: { status: newRoomStatus as any },
          });
        }

        await tx.auditLog.create({
          data: {
            action: 'ROOM_DEALLOCATION',
            entity: 'RoomAllocation',
            entityId: activeDbAlloc.id,
            userId: params.deallocatedById || 'SYSTEM',
            description: `Deallocated student (${studentId}) from room. Bed is now available.`,
          },
        });
      });
    }
  } catch (err) {
    if (!isDemoFallbackAllowed()) {
      throw err;
    }
    console.warn('DB deallocation unreachable, falling back to memory store:', err);
  }

  alloc.status = 'VACATED';
  alloc.vacatedAt = new Date().toISOString();
  alloc.reason = reason || 'Student checked out / vacated';

  const bed = memoryBeds.find((b) => b.id === alloc.bedId);
  if (bed) bed.status = 'AVAILABLE';

  return {
    success: true,
    message: `Student ${alloc.studentName} successfully deallocated from Room. Bed is now available.`,
  };
}

// ==========================================
// ROOM CHANGE & BED ALLOCATION APPLICATION SERVICES
// ==========================================

const NEW_BED_MARKER = '[NEW_BED_ALLOCATION]';
const PREF_BED_REGEX = /\[PREF_BED:([^\]]+)\]/;

function buildApplicationComment(
  userComment: string | undefined,
  isNewAllocation: boolean,
  preferredBedId?: string
): string | undefined {
  const parts: string[] = [];
  if (isNewAllocation) parts.push(NEW_BED_MARKER);
  if (preferredBedId) parts.push(`[PREF_BED:${preferredBedId}]`);
  if (userComment && userComment.trim()) parts.push(userComment.trim());
  return parts.length > 0 ? parts.join(' ') : undefined;
}

function parseApplicationComment(comment?: string | null): {
  isNewAllocation: boolean;
  preferredBedId?: string;
  cleanComment?: string;
} {
  if (!comment) return { isNewAllocation: false };
  const isNewAllocation = comment.includes(NEW_BED_MARKER);
  const bedMatch = comment.match(PREF_BED_REGEX);
  const preferredBedId = bedMatch?.[1];
  const clean = comment
    .replace(NEW_BED_MARKER, '')
    .replace(PREF_BED_REGEX, '')
    .trim();
  return {
    isNewAllocation,
    preferredBedId,
    cleanComment: clean || undefined,
  };
}

function isGenderCompatible(studentGender?: string | null, roomGender?: string | null): boolean {
  if (!studentGender || !roomGender) return true;
  const sg = studentGender.toLowerCase();
  const rg = roomGender.toLowerCase();
  if (rg === 'co-ed' || rg === 'coed' || rg === 'any') return true;
  if (sg === 'male' && (rg === 'girls' || rg === 'female')) return false;
  if (sg === 'female' && (rg === 'boys' || rg === 'male')) return false;
  return true;
}

async function recalculateRoomStatusTx(tx: any, roomId: string) {
  const room = await tx.room.findUnique({
    where: { id: roomId },
    include: { beds: true },
  });
  if (!room) return;
  const normStatus = String(room.status).toUpperCase();
  if (normStatus === 'MAINTENANCE' || normStatus === 'RESERVED' || normStatus === 'BLOCKED') {
    return;
  }
  const occupiedCount = room.beds.filter((b: any) => b.status === 'OCCUPIED').length;
  const nextStatus =
    occupiedCount === 0
      ? 'VACANT'
      : occupiedCount < room.capacity
        ? 'PARTIALLY_OCCUPIED'
        : 'OCCUPIED';
  if (nextStatus !== room.status) {
    await tx.room.update({
      where: { id: roomId },
      data: { status: nextStatus },
    });
  }
}

export async function submitRoomChangeRequest(params: {
  studentId: string;
  preferredRoomId: string;
  preferredBedId?: string;
  requestType?: 'BED_ALLOCATION' | 'ROOM_CHANGE';
  reason: string;
  comment?: string;
}): Promise<{ success: boolean; message: string; request?: RoomChangeRequestItem }> {
  const { studentId, preferredRoomId, preferredBedId, requestType, reason, comment } = params;

  try {
    // 1. Resolve student & active allocation from PostgreSQL
    const dbStudent = await prisma.student.findFirst({
      where: {
        OR: [{ id: studentId }, { userId: studentId }, { studentId }],
      },
      include: {
        user: true,
        roomAllocations: {
          where: { status: 'ACTIVE' },
          include: {
            bed: {
              include: {
                room: {
                  include: {
                    floor: { include: { block: { include: { hostel: true } } } },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (dbStudent) {
      const activeAlloc = dbStudent.roomAllocations[0];

      // Check existing pending request in DB
      const existingPending = await prisma.roomChangeRequest.findFirst({
        where: { studentId: dbStudent.id, status: 'PENDING' },
      });
      if (existingPending) {
        return {
          success: false,
          message: 'You already have an active pending room change request in review.',
        };
      }

      // Resolve preferred target room in DB
      const targetRoom = await prisma.room.findFirst({
        where: {
          OR: [{ id: preferredRoomId }, { roomNumber: preferredRoomId }],
        },
        include: {
          beds: true,
          floor: { include: { block: { include: { hostel: true } } } },
        },
      });

      if (!targetRoom) {
        return { success: false, message: 'Requested room does not exist.' };
      }

      const normTargetStatus = String(targetRoom.status).toUpperCase().replace(/\s+/g, '_');
      if (normTargetStatus === 'MAINTENANCE' || normTargetStatus === 'BLOCKED') {
        return {
          success: false,
          message: `Requested room is currently unavailable (${targetRoom.status}).`,
        };
      }

      const targetGender =
        targetRoom.genderCategory ||
        targetRoom.floor.block.genderCategory ||
        targetRoom.floor.block.hostel.genderCategory;
      if (!isGenderCompatible(dbStudent.gender, targetGender)) {
        return {
          success: false,
          message: `Gender policy mismatch: ${dbStudent.gender} resident cannot apply for ${targetGender} room.`,
        };
      }

      const availableBeds = targetRoom.beds.filter((b) => b.status === 'AVAILABLE');
      if (availableBeds.length === 0) {
        return {
          success: false,
          message: `Room ${targetRoom.roomNumber} is currently at FULL capacity.`,
        };
      }

      let chosenBed = preferredBedId
        ? targetRoom.beds.find((b) => b.id === preferredBedId || b.bedNumber === preferredBedId)
        : undefined;
      if (preferredBedId && (!chosenBed || chosenBed.status !== 'AVAILABLE')) {
        return {
          success: false,
          message: 'Selected preferred bed is no longer available.',
        };
      }

      if (activeAlloc && activeAlloc.bed.roomId === targetRoom.id) {
        return {
          success: false,
          message: 'Preferred room cannot be the same as your currently allocated room.',
        };
      }

      const isNewAlloc = !activeAlloc;
      if (isNewAlloc && requestType !== 'BED_ALLOCATION') {
        return {
          success: false,
          message: 'You must have an active room allocation before requesting a room change.',
        };
      }

      const storedComment = buildApplicationComment(
        comment,
        isNewAlloc,
        chosenBed?.id
      );

      const created = await prisma.$transaction(
        async (tx) => {
          const reqRecord = await tx.roomChangeRequest.create({
            data: {
              studentId: dbStudent.id,
              currentRoomId: activeAlloc ? activeAlloc.bed.roomId : targetRoom.id,
              currentBedId: activeAlloc ? activeAlloc.bedId : null,
              preferredRoomId: targetRoom.id,
              reason: reason.trim(),
              comment: storedComment || null,
              status: 'PENDING',
            },
            include: {
              student: true,
              currentRoom: {
                include: { floor: { include: { block: { include: { hostel: true } } } } },
              },
              preferredRoom: {
                include: { floor: { include: { block: { include: { hostel: true } } } } },
              },
            },
          });

          await tx.auditLog.create({
            data: {
              action: isNewAlloc ? 'BED_ALLOCATION_APPLIED' : 'ROOM_CHANGE_REQUESTED',
              entity: 'RoomChangeRequest',
              entityId: reqRecord.id,
              userId: dbStudent.userId,
              description: isNewAlloc
                ? `Applied for new bed allocation in ${targetRoom.floor.block.hostel.name} Room ${targetRoom.roomNumber}`
                : `Requested transfer from Room ${activeAlloc.bed.room.roomNumber} to Room ${targetRoom.roomNumber}`,
            },
          });

          return reqRecord;
        },
        { maxWait: 10000, timeout: 15000 }
      );

      return {
        success: true,
        message: isNewAlloc
          ? 'Bed allocation application submitted successfully and queued for warden approval.'
          : 'Room change request submitted successfully and queued for warden review.',
        request: {
          id: created.id,
          studentId: created.studentId,
          studentName: `${created.student.firstName} ${created.student.lastName}`,
          studentRegNo: created.student.studentId,
          department: created.student.department,
          academicYear: created.student.academicYear,
          requestType: isNewAlloc ? 'BED_ALLOCATION' : 'ROOM_CHANGE',
          currentRoomId: isNewAlloc ? '' : created.currentRoomId,
          currentRoomNumber: isNewAlloc ? 'Unallocated' : created.currentRoom.roomNumber,
          currentHostelName: isNewAlloc ? 'New Applicant' : created.currentRoom.floor.block.hostel.name,
          currentBlockName: isNewAlloc ? undefined : created.currentRoom.floor.block.name,
          currentBedNumber: isNewAlloc ? 'None' : activeAlloc?.bed.bedNumber || 'Current Bed',
          preferredRoomId: created.preferredRoomId,
          preferredRoomNumber: created.preferredRoom.roomNumber,
          preferredHostelName: created.preferredRoom.floor.block.hostel.name,
          preferredBlockName: created.preferredRoom.floor.block.name,
          preferredBedId: chosenBed?.id,
          preferredBedNumber: chosenBed?.bedNumber,
          reason: created.reason,
          comment: parseApplicationComment(created.comment).cleanComment,
          status: created.status as any,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        },
      };
    }
  } catch (err) {
    if (!isDemoFallbackAllowed()) {
      throw err;
    }
    console.warn('DB submitRoomChangeRequest failed, falling back to memory store:', err);
  }

  if (!isDemoFallbackAllowed()) {
    throw new NotFoundError('Student record not found in database.');
  }

  // Memory fallback (dev with ENABLE_DEMO_FALLBACK=true only)
  const student = findStudent(studentId);
  const activeAlloc = memoryAllocations.find(
    (a) =>
      (a.studentId === studentId ||
        a.studentRegNo === studentId ||
        (student && (a.studentId === student.id || a.studentRegNo === student.studentId)) ||
        (studentId === 'demo-student-01' && (a.studentId === 'demo-student-01' || a.studentRegNo === 'STU2024012'))) &&
      a.status === 'ACTIVE'
  );

  if (!activeAlloc && requestType !== 'BED_ALLOCATION') {
    return {
      success: false,
      message: 'You must have an active room allocation before requesting a room change.',
    };
  }

  if (activeAlloc && activeAlloc.roomId === preferredRoomId) {
    return {
      success: false,
      message: 'Preferred room cannot be the same as your currently allocated room.',
    };
  }

  const targetRoom = await getRoomById(preferredRoomId);
  if (!targetRoom) {
    return { success: false, message: 'Requested room does not exist.' };
  }

  const normTargetStatus = String(targetRoom.status).toUpperCase().replace(/\s+/g, '_');
  if (normTargetStatus === 'MAINTENANCE' || normTargetStatus === 'BLOCKED') {
    return {
      success: false,
      message: `Requested room is currently unavailable (${targetRoom.status}).`,
    };
  }

  const existingPending = memoryRoomChanges.find(
    (rc) =>
      (rc.studentId === (activeAlloc?.studentId || studentId)) &&
      rc.status === 'PENDING'
  );
  if (existingPending) {
    return {
      success: false,
      message: 'You already have an active pending room change request in review.',
    };
  }

  const currentRoom = activeAlloc ? await getRoomById(activeAlloc.roomId) : null;
  const curBed = activeAlloc ? memoryBeds.find((b) => b.id === activeAlloc.bedId) : null;
  const newRequest: MemoryRoomChange = {
    id: `rc-${Date.now()}`,
    studentId: activeAlloc?.studentId || student?.id || studentId,
    studentName:
      activeAlloc?.studentName ||
      (student ? `${student.firstName} ${student.lastName}` : 'Student'),
    studentRegNo: activeAlloc?.studentRegNo || student?.studentId || studentId,
    department: activeAlloc?.department || student?.department || 'General',
    currentRoomId: activeAlloc?.roomId || targetRoom.id,
    currentBedId: activeAlloc?.bedId,
    preferredRoomId: targetRoom.id,
    reason,
    comment,
    status: 'PENDING',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  memoryRoomChanges.unshift(newRequest);

  return {
    success: true,
    message: 'Request submitted successfully and queued for warden review.',
    request: {
      id: newRequest.id,
      studentId: newRequest.studentId,
      studentName: newRequest.studentName,
      studentRegNo: newRequest.studentRegNo,
      department: newRequest.department,
      requestType: activeAlloc ? 'ROOM_CHANGE' : 'BED_ALLOCATION',
      currentRoomId: activeAlloc ? currentRoom?.id || activeAlloc.roomId : '',
      currentRoomNumber: activeAlloc ? currentRoom?.roomNumber || 'Current Room' : 'Unallocated',
      currentHostelName: activeAlloc ? currentRoom?.hostelName : 'New Applicant',
      currentBlockName: currentRoom?.block,
      currentBedNumber: activeAlloc ? curBed?.bedNumber || 'Bed-A' : 'None',
      preferredRoomId: targetRoom.id,
      preferredRoomNumber: targetRoom.roomNumber,
      preferredHostelName: targetRoom.hostelName,
      preferredBlockName: targetRoom.block,
      reason: newRequest.reason,
      comment: newRequest.comment,
      status: 'PENDING',
      createdAt: newRequest.createdAt,
      updatedAt: newRequest.updatedAt,
    },
  };
}

export async function listRoomChangeRequests(filters?: {
  studentId?: string;
  status?: string;
  hostelId?: string;
}): Promise<RoomChangeRequestItem[]> {
  try {
    const dbRequests = await prisma.roomChangeRequest.findMany({
      where: {
        ...(filters?.studentId && {
          OR: [
            { studentId: filters.studentId },
            { student: { userId: filters.studentId } },
            { student: { studentId: filters.studentId } },
          ],
        }),
        ...(filters?.status && {
          status: filters.status.toUpperCase() as any,
        }),
      },
      include: {
        student: true,
        currentRoom: {
          include: {
            floor: { include: { block: { include: { hostel: true } } } },
          },
        },
        preferredRoom: {
          include: {
            beds: true,
            floor: { include: { block: { include: { hostel: true } } } },
          },
        },
        reviewedBy: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const bedIds = dbRequests
      .map((r) => r.currentBedId)
      .filter((id): id is string => Boolean(id));
    const currentBeds =
      bedIds.length > 0
        ? await prisma.bed.findMany({ where: { id: { in: bedIds } } })
        : [];
    const bedMap = new Map(currentBeds.map((b) => [b.id, b.bedNumber]));

    return dbRequests.map((r) => {
      const parsed = parseApplicationComment(r.comment);
      const isNewAlloc = parsed.isNewAllocation || !r.currentBedId;
      const prefBed = parsed.preferredBedId
        ? r.preferredRoom.beds.find((b) => b.id === parsed.preferredBedId)
        : undefined;

      return {
        id: r.id,
        studentId: r.studentId,
        studentName: `${r.student.firstName} ${r.student.lastName}`,
        studentRegNo: r.student.studentId,
        department: r.student.department,
        academicYear: r.student.academicYear,
        requestType: isNewAlloc ? 'BED_ALLOCATION' : 'ROOM_CHANGE',
        currentRoomId: isNewAlloc ? '' : r.currentRoomId,
        currentRoomNumber: isNewAlloc ? 'Unallocated' : r.currentRoom.roomNumber,
        currentHostelName: isNewAlloc ? 'New Applicant' : r.currentRoom.floor.block.hostel.name,
        currentBlockName: isNewAlloc ? undefined : r.currentRoom.floor.block.name,
        currentBedNumber: isNewAlloc
          ? 'None'
          : (r.currentBedId && bedMap.get(r.currentBedId)) || 'Current Bed',
        preferredRoomId: r.preferredRoomId,
        preferredRoomNumber: r.preferredRoom.roomNumber,
        preferredHostelName: r.preferredRoom.floor.block.hostel.name,
        preferredBlockName: r.preferredRoom.floor.block.name,
        preferredBedId: prefBed?.id,
        preferredBedNumber: prefBed?.bedNumber,
        reason: r.reason,
        comment: parsed.cleanComment,
        status: r.status as any,
        wardenRemarks: r.wardenRemarks || undefined,
        reviewedByName: r.reviewedBy?.name || undefined,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      };
    });
  } catch (err) {
    if (!isDemoFallbackAllowed()) {
      throw err;
    }
    console.warn('DB listRoomChangeRequests failed, using memory store:', err);
  }

  // Memory fallback
  const rooms = await listRooms();
  return memoryRoomChanges
    .filter((rc) => {
      if (
        filters?.studentId &&
        rc.studentId !== filters.studentId &&
        rc.studentRegNo !== filters.studentId
      ) {
        return false;
      }
      if (
        filters?.status &&
        rc.status !== filters.status.toUpperCase()
      ) {
        return false;
      }
      return true;
    })
    .map((rc) => {
      const curRoom = rooms.find((r) => r.id === rc.currentRoomId);
      const prefRoom = rooms.find((r) => r.id === rc.preferredRoomId);
      const curBed = memoryBeds.find((b) => b.id === rc.currentBedId);

      return {
        id: rc.id,
        studentId: rc.studentId,
        studentName: rc.studentName,
        studentRegNo: rc.studentRegNo,
        department: rc.department,
        currentRoomId: rc.currentRoomId,
        currentRoomNumber: curRoom?.roomNumber || 'Room 101',
        currentHostelName: curRoom?.hostelName || 'Boys Hostel A',
        currentBlockName: curRoom?.block || 'Block A',
        currentBedNumber: curBed?.bedNumber || '101-A',
        preferredRoomId: rc.preferredRoomId,
        preferredRoomNumber: prefRoom?.roomNumber || 'Room 205',
        preferredHostelName: prefRoom?.hostelName || 'Boys Hostel A',
        preferredBlockName: prefRoom?.block || 'Block A',
        reason: rc.reason,
        comment: rc.comment,
        status: rc.status as any,
        wardenRemarks: rc.wardenRemarks,
        reviewedByName: rc.reviewedByName,
        createdAt: rc.createdAt,
        updatedAt: rc.updatedAt,
      };
    });
}

export async function reviewRoomChangeRequest(
  requestId: string,
  params: {
    decision: 'APPROVED' | 'REJECTED' | 'CANCELLED';
    wardenId: string;
    wardenName?: string;
    wardenRemarks?: string;
  }
): Promise<{ success: boolean; message: string; request?: RoomChangeRequestItem }> {
  const { decision, wardenId, wardenName, wardenRemarks } = params;

  try {
    const dbReq = await prisma.roomChangeRequest.findUnique({
      where: { id: requestId },
      include: {
        student: true,
        currentRoom: true,
        preferredRoom: {
          include: {
            beds: true,
            floor: { include: { block: { include: { hostel: true } } } },
          },
        },
      },
    });

    if (dbReq) {
      if (dbReq.status !== 'PENDING') {
        return {
          success: false,
          message: `Request is already in ${dbReq.status} status and cannot be modified.`,
        };
      }

      const parsed = parseApplicationComment(dbReq.comment);
      const finalRemarks =
        wardenRemarks ||
        (decision === 'APPROVED'
          ? 'Approved after review of eligibility and room availability.'
          : `Request ${decision.toLowerCase()} by hostel administration.`);

      if (decision === 'APPROVED') {
        const normTargetStatus = String(dbReq.preferredRoom.status).toUpperCase().replace(/\s+/g, '_');
        if (normTargetStatus === 'MAINTENANCE' || normTargetStatus === 'BLOCKED') {
          return {
            success: false,
            message: `Cannot approve request: Target Room ${dbReq.preferredRoom.roomNumber} is currently unavailable (${dbReq.preferredRoom.status}).`,
          };
        }

        const availableBeds = dbReq.preferredRoom.beds.filter((b) => b.status === 'AVAILABLE');
        const chosenBed =
          (parsed.preferredBedId
            ? availableBeds.find((b) => b.id === parsed.preferredBedId)
            : undefined) || availableBeds[0];

        if (!chosenBed) {
          return {
            success: false,
            message: `Cannot approve request: Target Room ${dbReq.preferredRoom.roomNumber} is at full capacity.`,
          };
        }

        await prisma.$transaction(
          async (tx) => {
            // 1. Update request
            await tx.roomChangeRequest.update({
              where: { id: requestId },
              data: {
                status: 'APPROVED',
                wardenRemarks: finalRemarks,
                reviewedById: wardenId,
              },
            });

            // 2. Vacate/transfer previous active allocation if student had one
            const prevDbAlloc = await tx.roomAllocation.findFirst({
              where: { studentId: dbReq.studentId, status: 'ACTIVE' },
              include: { bed: true },
            });

            if (prevDbAlloc) {
              await tx.roomAllocation.update({
                where: { id: prevDbAlloc.id },
                data: {
                  status: 'TRANSFERRED',
                  vacatedAt: new Date(),
                  reason: `Transferred to Room ${dbReq.preferredRoom.roomNumber}: ${dbReq.reason}`,
                },
              });

              await tx.bed.update({
                where: { id: prevDbAlloc.bedId },
                data: { status: 'AVAILABLE' },
              });

              await recalculateRoomStatusTx(tx, prevDbAlloc.bed.roomId);
            }

            // 3. Occupy target bed and create active allocation
            await tx.bed.update({
              where: { id: chosenBed.id },
              data: { status: 'OCCUPIED' },
            });

            await tx.roomAllocation.create({
              data: {
                studentId: dbReq.studentId,
                bedId: chosenBed.id,
                status: 'ACTIVE',
                reason: parsed.isNewAllocation
                  ? `Approved bed allocation: ${dbReq.reason}`
                  : `Approved room change: ${dbReq.reason}`,
                allocatedById: wardenId,
              },
            });

            await recalculateRoomStatusTx(tx, dbReq.preferredRoomId);

            // 4. Audit Log
            await tx.auditLog.create({
              data: {
                action: parsed.isNewAllocation ? 'BED_ALLOCATION_APPROVED' : 'ROOM_CHANGE_APPROVAL',
                entity: 'RoomChangeRequest',
                entityId: requestId,
                userId: wardenId,
                description: `Approved ${parsed.isNewAllocation ? 'bed allocation' : 'room change'} for ${dbReq.student.firstName} ${dbReq.student.lastName} (${dbReq.student.studentId}) -> Room ${dbReq.preferredRoom.roomNumber} (${chosenBed.bedNumber})`,
              },
            });
          },
          { maxWait: 10000, timeout: 15000 }
        );

        const requests = await listRoomChangeRequests();
        const updatedItem = requests.find((r) => r.id === requestId);

        return {
          success: true,
          message: `Application approved! ${dbReq.student.firstName} ${dbReq.student.lastName} allocated to Room ${dbReq.preferredRoom.roomNumber} (${chosenBed.bedNumber}).`,
          request: updatedItem,
        };
      }

      // REJECTED or CANCELLED
      await prisma.$transaction(
        async (tx) => {
          await tx.roomChangeRequest.update({
            where: { id: requestId },
            data: {
              status: decision as any,
              wardenRemarks: finalRemarks,
              ...(decision !== 'CANCELLED' && { reviewedById: wardenId }),
            },
          });

          await tx.auditLog.create({
            data: {
              action: `ROOM_CHANGE_${decision}`,
              entity: 'RoomChangeRequest',
              entityId: requestId,
              userId: wardenId,
              description: `Application marked as ${decision} for student ${dbReq.student.firstName} ${dbReq.student.lastName} (${dbReq.student.studentId})`,
            },
          });
        },
        { maxWait: 10000, timeout: 15000 }
      );

      const requests = await listRoomChangeRequests();
      const updatedItem = requests.find((r) => r.id === requestId);

      return {
        success: true,
        message: `Application marked as ${decision}.`,
        request: updatedItem,
      };
    }
  } catch (err) {
    if (!isDemoFallbackAllowed()) {
      throw err;
    }
    console.warn('DB reviewRoomChangeRequest failed, checking memory store:', err);
  }

  if (!isDemoFallbackAllowed()) {
    return { success: false, message: 'Room change request not found.' };
  }

  // Memory fallback
  const req = memoryRoomChanges.find((r) => r.id === requestId);
  if (!req) {
    return { success: false, message: 'Room change request not found.' };
  }
  if (req.status !== 'PENDING') {
    return {
      success: false,
      message: `Request is already in ${req.status} status and cannot be modified.`,
    };
  }

  if (decision === 'APPROVED') {
    const targetRoom = await getRoomById(req.preferredRoomId);
    if (!targetRoom) {
      return { success: false, message: 'Target room does not exist.' };
    }
    if (targetRoom.occupied >= targetRoom.capacity) {
      return {
        success: false,
        message: `Cannot approve request: Target Room ${targetRoom.roomNumber} is at full capacity (${targetRoom.occupied}/${targetRoom.capacity}).`,
      };
    }

    const prevAlloc = memoryAllocations.find(
      (a) =>
        (a.studentId === req.studentId || a.studentRegNo === req.studentRegNo) &&
        a.status === 'ACTIVE'
    );
    if (prevAlloc) {
      prevAlloc.status = 'TRANSFERRED';
      prevAlloc.vacatedAt = new Date().toISOString();
      prevAlloc.reason = `Transferred to Room ${targetRoom.roomNumber}: ${req.reason}`;
      const oldBed = memoryBeds.find((b) => b.id === prevAlloc.bedId);
      if (oldBed) oldBed.status = 'AVAILABLE';
    }

    const targetBeds = memoryBeds.filter((b) => b.roomId === targetRoom.id);
    let newBed = targetBeds.find((b) => b.status === 'AVAILABLE');
    if (!newBed) {
      newBed = {
        id: `bed-${targetRoom.id}-${Date.now()}`,
        roomId: targetRoom.id,
        bedNumber: `${targetRoom.roomNumber}-${String.fromCharCode(65 + targetRoom.occupied)}`,
        status: 'OCCUPIED',
      };
      memoryBeds.push(newBed);
    } else {
      newBed.status = 'OCCUPIED';
    }

    memoryAllocations.push({
      id: `alloc-${Date.now()}`,
      studentId: req.studentId,
      studentName: req.studentName,
      studentRegNo: req.studentRegNo,
      department: req.department,
      gender: 'Male',
      bedId: newBed.id,
      roomId: targetRoom.id,
      allocatedAt: new Date().toISOString(),
      status: 'ACTIVE',
      reason: `Approved room change: ${req.reason}`,
      allocatedById: wardenId,
      allocatedByName: wardenName || 'Hostel Warden',
    });

    req.status = 'APPROVED';
    req.wardenRemarks = wardenRemarks || 'Approved after review of eligibility and room availability.';
    req.reviewedById = wardenId;
    req.reviewedByName = wardenName || 'Hostel Warden';
    req.updatedAt = new Date().toISOString();

    const requests = await listRoomChangeRequests();
    return {
      success: true,
      message: `Room change request approved! Student ${req.studentName} transferred to Room ${targetRoom.roomNumber} (${newBed.bedNumber}).`,
      request: requests.find((r) => r.id === req.id),
    };
  }

  req.status = decision;
  req.wardenRemarks = wardenRemarks || `Request ${decision.toLowerCase()} by hostel administration.`;
  req.reviewedById = wardenId;
  req.reviewedByName = wardenName || 'Hostel Warden';
  req.updatedAt = new Date().toISOString();

  const requests = await listRoomChangeRequests();
  return {
    success: true,
    message: `Room change request marked as ${decision}.`,
    request: requests.find((r) => r.id === req.id),
  };
}

// ==========================================
// ALLOCATION HISTORY SERVICES
// ==========================================

export async function getAllocationHistory(filters?: {
  studentId?: string;
  roomId?: string;
  hostelId?: string;
}): Promise<RoomAllocationHistoryItem[]> {
  try {
    const dbAllocations = await prisma.roomAllocation.findMany({
      where: {
        ...(filters?.studentId && {
          OR: [
            { studentId: filters.studentId },
            { student: { userId: filters.studentId } },
            { student: { studentId: filters.studentId } },
          ],
        }),
        ...(filters?.roomId && { bed: { roomId: filters.roomId } }),
      },
      include: {
        student: true,
        bed: {
          include: {
            room: {
              include: {
                floor: { include: { block: { include: { hostel: true } } } },
              },
            },
          },
        },
        allocatedBy: true,
      },
      orderBy: { allocatedAt: 'desc' },
    });

    return dbAllocations.map((a) => ({
      id: a.id,
      studentId: a.studentId,
      studentName: `${a.student.firstName} ${a.student.lastName}`,
      studentRegNo: a.student.studentId,
      department: a.student.department,
      gender: a.student.gender,
      roomId: a.bed.roomId,
      roomNumber: a.bed.room.roomNumber,
      hostelName: a.bed.room.floor.block.hostel.name,
      blockName: a.bed.room.floor.block.name,
      floorNumber: a.bed.room.floor.floorNumber,
      bedNumber: a.bed.bedNumber,
      allocatedAt: a.allocatedAt.toISOString(),
      vacatedAt: a.vacatedAt?.toISOString() || undefined,
      status: a.status as any,
      reason: a.reason || undefined,
      allocatedByName: a.allocatedBy?.name || 'Administrator',
    }));
  } catch (err) {
    if (!isDemoFallbackAllowed()) {
      throw err;
    }
    console.warn('DB getAllocationHistory failed, using memory store:', err);
  }

  // Memory fallback
  const rooms = await listRooms();
  return memoryAllocations
    .filter((a) => {
      if (
        filters?.studentId &&
        a.studentId !== filters.studentId &&
        a.studentRegNo !== filters.studentId
      ) {
        return false;
      }
      if (filters?.roomId && a.roomId !== filters.roomId) {
        return false;
      }
      return true;
    })
    .map((a) => {
      const room = rooms.find((r) => r.id === a.roomId);
      const bed = memoryBeds.find((b) => b.id === a.bedId);

      return {
        id: a.id,
        studentId: a.studentId,
        studentName: a.studentName,
        studentRegNo: a.studentRegNo,
        department: a.department,
        gender: a.gender,
        roomId: a.roomId,
        roomNumber: room?.roomNumber || '101',
        hostelName: room?.hostelName || 'Boys Hostel A',
        blockName: room?.block || 'Block A',
        floorNumber: room?.floor || 1,
        bedNumber: bed?.bedNumber || '101-A',
        allocatedAt: a.allocatedAt,
        vacatedAt: a.vacatedAt,
        status: a.status,
        reason: a.reason,
        allocatedByName: a.allocatedByName || 'Super Administrator',
      };
    })
    .sort((a, b) => new Date(b.allocatedAt).getTime() - new Date(a.allocatedAt).getTime());
}

// ==========================================
// WARDEN & STUDENT STATS HELPERS
// ==========================================

export async function getWardenRoomStats(wardenId?: string, hostelId?: string) {
  const rooms = await listRooms({ hostelId });
  const hostels = await listHostels();
  const roomChanges = await listRoomChangeRequests({ status: 'PENDING' });
  const damagedAssets = await listRoomAssets(undefined, 'DAMAGED');
  const repairAssets = await listRoomAssets(undefined, 'REPAIR_REQUIRED');

  let totalCapacity = 0;
  let occupiedBeds = 0;
  let vacantRooms = 0;
  let partiallyOccupiedRooms = 0;
  let fullRooms = 0;
  let maintenanceRooms = 0;
  let reservedRooms = 0;

  rooms.forEach((r) => {
    totalCapacity += r.capacity;
    occupiedBeds += r.occupied;

    const normStatus = String(r.status).toUpperCase().replace(/\s+/g, '_');
    if (normStatus === 'MAINTENANCE') maintenanceRooms++;
    else if (normStatus === 'RESERVED' || normStatus === 'BLOCKED') reservedRooms++;
    else if (r.occupied === 0) vacantRooms++;
    else if (r.occupied >= r.capacity) fullRooms++;
    else partiallyOccupiedRooms++;
  });

  return {
    totalRooms: rooms.length,
    occupiedRooms: fullRooms,
    partiallyOccupiedRooms,
    vacantRooms,
    maintenanceRooms,
    reservedRooms,
    totalBeds: totalCapacity,
    occupiedBeds,
    availableBeds: Math.max(0, totalCapacity - occupiedBeds),
    pendingChangeRequests: roomChanges.length,
    damagedAssetsCount: damagedAssets.length + repairAssets.length,
    hostelsSummary: hostels,
  };
}

export async function getStudentRoomInfo(studentUserIdOrId: string) {
  const history = await getAllocationHistory({ studentId: studentUserIdOrId });
  const activeAlloc = history.find((h) => h.status === 'ACTIVE');

  if (!activeAlloc) {
    return {
      hasActiveAllocation: false,
      currentAllocation: null,
      roomDetails: null,
      roommates: [],
      history,
    };
  }

  const room = await getRoomById(activeAlloc.roomId || activeAlloc.roomNumber);
  const roommates =
    room?.assignedStudents.filter(
      (s) => s.studentId !== activeAlloc.studentRegNo && s.id !== activeAlloc.studentId
    ) || [];

  const changeRequests = await listRoomChangeRequests({ studentId: studentUserIdOrId });

  return {
    hasActiveAllocation: true,
    currentAllocation: activeAlloc,
    roomDetails: room,
    roommates,
    history,
    changeRequests,
  };
}
