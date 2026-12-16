import { prisma } from '@/lib/db/prisma';
import {
  ComplaintCategory,
  ComplaintPriority,
  ComplaintStatus,
  VoteType,
  ResolutionStatus,
} from '@prisma/client';
import {
  isDemoFallbackAllowed,
  ValidationError,
  NotFoundError,
  ForbiddenError,
  ConflictError,
  logAuditEventTx,
  validateRequiredString,
} from './service-helpers';

export interface CreateComplaintInput {
  studentId?: string;
  hostelId?: string;
  blockId?: string;
  roomId?: string;
  category: string;
  priority: string;
  title: string;
  description: string;
  imageUrl?: string;
  actor?: {
    userId: string;
    role: string;
    name?: string;
  };
}

export interface UpdateComplaintInput {
  status?: string;
  assignedToId?: string;
  resolutionNotes?: string;
  title?: string;
  description?: string;
}

export interface RateComplaintInput {
  score: number;
  comment?: string;
  resolutionStatus?: 'FULLY_RESOLVED' | 'PARTIALLY_RESOLVED' | 'NOT_RESOLVED';
}

export { VoteType };

export interface MemoryVote {
  userId: string;
  voteType: VoteType;
}

// In-Memory store fallback for demo & resilient execution
export interface MemoryComplaint {
  id: string;
  ticketNumber: string;
  studentId: string;
  studentName: string;
  studentRegNo: string;
  hostelId: string;
  hostelName: string;
  blockId?: string;
  roomId: string;
  roomNumber: string;
  category: string;
  priority: string;
  status: string;
  title: string;
  description: string;
  imageUrl?: string;
  resolutionNotes?: string;
  assignedToId?: string;
  assignedToName?: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
  votes: MemoryVote[];
  rating?: {
    score: number;
    comment?: string;
    resolutionStatus: string;
    createdAt: string;
  };
}

const memoryComplaints: MemoryComplaint[] = [
  {
    id: 'comp-1040',
    ticketNumber: 'TKT-1040',
    studentId: 'demo-student-01',
    studentName: 'Rahul Kumar',
    studentRegNo: 'STU2024012',
    hostelId: 'hostel-bha',
    hostelName: 'Boys Hostel A',
    roomId: 'room-101',
    roomNumber: '101',
    category: 'ELECTRICAL',
    priority: 'HIGH',
    status: 'RESOLVED',
    title: 'Ceiling fan regulator sparkling and malfunctioning',
    description: 'Fan speed regulator sparks when turned to level 4 and vibrates violently.',
    resolutionNotes: 'Replaced fan regulator switchboard with new 4-step modular regulator.',
    assignedToId: 'demo-maintenance-01',
    assignedToName: 'Suresh Kumar (Electrician)',
    createdAt: new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString(),
    updatedAt: new Date(Date.now() - 1 * 24 * 3600 * 1000).toISOString(),
    resolvedAt: new Date(Date.now() - 1 * 24 * 3600 * 1000).toISOString(),
    votes: [{ userId: 'demo-student-01', voteType: 'UPVOTE' }],
    rating: {
      score: 5,
      comment: 'Replaced on the same day. Great and prompt service!',
      resolutionStatus: 'FULLY_RESOLVED',
      createdAt: new Date(Date.now() - 12 * 3600 * 1000).toISOString(),
    },
  },
  {
    id: 'comp-1041',
    ticketNumber: 'TKT-1041',
    studentId: 'demo-student-02',
    studentName: 'Vikram Singh',
    studentRegNo: 'STU2024045',
    hostelId: 'hostel-bha',
    hostelName: 'Boys Hostel A',
    roomId: 'room-204',
    roomNumber: '204',
    category: 'PLUMBING',
    priority: 'URGENT',
    status: 'IN_PROGRESS',
    title: 'Bathroom pipe leakage in 2nd Floor common washroom',
    description: 'Continuous water leakage from overhead pipe causing water stagnation on 2nd floor.',
    assignedToId: 'demo-maintenance-01',
    assignedToName: 'Suresh Kumar (Electrician)',
    createdAt: new Date(Date.now() - 1 * 24 * 3600 * 1000).toISOString(),
    updatedAt: new Date().toISOString(),
    votes: [
      { userId: 'demo-student-02', voteType: 'UPVOTE' },
      { userId: 'demo-student-03', voteType: 'UPVOTE' },
    ],
  },
  {
    id: 'comp-1042',
    ticketNumber: 'TKT-1042',
    studentId: 'demo-student-03',
    studentName: 'Amit Sharma',
    studentRegNo: 'STU2024089',
    hostelId: 'hostel-bha',
    hostelName: 'Boys Hostel A',
    roomId: 'room-310',
    roomNumber: '310',
    category: 'INTERNET',
    priority: 'MEDIUM',
    status: 'OPEN',
    title: 'Wi-Fi Access Point 3B dropping packets intermittently',
    description: 'Hostel Wi-Fi disconnects every 10 minutes during evening peak study hours.',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    votes: [
      { userId: 'demo-student-01', voteType: 'UPVOTE' },
      { userId: 'demo-student-03', voteType: 'UPVOTE' },
    ],
  },
  {
    id: 'comp-1043',
    ticketNumber: 'TKT-1043',
    studentId: 'demo-student-01',
    studentName: 'Rahul Kumar',
    studentRegNo: 'STU2024012',
    hostelId: 'hostel-bha',
    hostelName: 'Boys Hostel A',
    roomId: 'room-101',
    roomNumber: '101',
    category: 'WATER',
    priority: 'HIGH',
    status: 'UNDER_REVIEW',
    title: 'Water purifier filter replacement on 1st floor',
    description: 'RO water dispenser is showing red replace-filter indicator light.',
    createdAt: new Date(Date.now() - 5 * 3600 * 1000).toISOString(),
    updatedAt: new Date().toISOString(),
    votes: [{ userId: 'demo-student-01', voteType: 'UPVOTE' }],
  },
  {
    id: 'comp-1044',
    ticketNumber: 'TKT-1044',
    studentId: 'demo-student-04',
    studentName: 'Priya Sharma',
    studentRegNo: 'STU2024056',
    hostelId: 'hostel-gha',
    hostelName: 'Girls Hostel A',
    roomId: 'room-105',
    roomNumber: '105',
    category: 'FOOD_MESS',
    priority: 'MEDIUM',
    status: 'RESOLVED',
    title: 'Mess food quality feedback regarding dinner rotis',
    description: 'Rotis served in Tuesday dinner were undercooked.',
    resolutionNotes: 'Notified mess head chef. New kneading and baking temperature standards enforced.',
    createdAt: new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString(),
    updatedAt: new Date(Date.now() - 1 * 24 * 3600 * 1000).toISOString(),
    resolvedAt: new Date(Date.now() - 1 * 24 * 3600 * 1000).toISOString(),
    votes: [
      { userId: 'demo-student-04', voteType: 'UPVOTE' },
      { userId: 'demo-student-05', voteType: 'UPVOTE' },
    ],
    rating: {
      score: 4,
      comment: 'Addressed immediately by the mess manager.',
      resolutionStatus: 'FULLY_RESOLVED',
      createdAt: new Date().toISOString(),
    },
  },
  {
    id: 'comp-1045',
    ticketNumber: 'TKT-1045',
    studentId: 'demo-student-02',
    studentName: 'Vikram Singh',
    studentRegNo: 'STU2024045',
    hostelId: 'hostel-bha',
    hostelName: 'Boys Hostel A',
    roomId: 'room-204',
    roomNumber: '204',
    category: 'FURNITURE',
    priority: 'LOW',
    status: 'RESOLVED',
    title: 'Study table drawer handle broken',
    description: 'Drawer handle is loose and detached on left side.',
    resolutionNotes: 'Fitted new wooden handle and tightened brackets.',
    createdAt: new Date(Date.now() - 1 * 24 * 3600 * 1000).toISOString(),
    updatedAt: new Date().toISOString(),
    resolvedAt: new Date().toISOString(),
    votes: [{ userId: 'demo-student-02', voteType: 'UPVOTE' }],
  },
];

let ticketCounter = 1050;

export function formatCategoryName(category: string): string {
  const map: Record<string, string> = {
    PLUMBING: 'Plumbing',
    ELECTRICAL: 'Electrical',
    FURNITURE: 'Furniture',
    INTERNET: 'Internet',
    CLEANLINESS: 'Cleanliness',
    FOOD_MESS: 'Food / Mess',
    SECURITY: 'Security',
    ROOM: 'Room',
    WATER: 'Water',
    OTHER: 'Other',
  };
  return map[category?.toUpperCase()] || category;
}

export function formatPriorityName(priority: string): string {
  const map: Record<string, string> = {
    LOW: 'Low',
    MEDIUM: 'Medium',
    HIGH: 'High',
    URGENT: 'Urgent',
    CRITICAL: 'Critical',
  };
  return map[priority?.toUpperCase()] || priority;
}

export function formatStatusName(status: string): string {
  const map: Record<string, string> = {
    OPEN: 'Open',
    UNDER_REVIEW: 'Under Review',
    ASSIGNED: 'Assigned',
    IN_PROGRESS: 'In Progress',
    RESOLVED: 'Resolved',
    CLOSED: 'Closed',
    REJECTED: 'Rejected',
  };
  return map[status?.toUpperCase()] || status;
}

function normalizeComplaintCategory(cat: string): ComplaintCategory {
  const normalized = cat.toUpperCase().replace(/\s+/g, '_').replace('/', '_');
  const valid: ComplaintCategory[] = [
    'PLUMBING',
    'ELECTRICAL',
    'FURNITURE',
    'INTERNET',
    'CLEANLINESS',
    'FOOD_MESS',
    'SECURITY',
    'ROOM',
    'WATER',
    'OTHER',
  ];
  return valid.includes(normalized as ComplaintCategory) ? (normalized as ComplaintCategory) : 'OTHER';
}

function normalizeComplaintPriority(prio: string): ComplaintPriority {
  const normalized = prio.toUpperCase();
  const valid: ComplaintPriority[] = ['LOW', 'MEDIUM', 'HIGH', 'URGENT', 'CRITICAL'];
  return valid.includes(normalized as ComplaintPriority) ? (normalized as ComplaintPriority) : 'MEDIUM';
}

function formatDbComplaint(c: any, currentUserId?: string) {
  const upvotesCount = c.votes ? c.votes.filter((v: any) => v.voteType === 'UPVOTE').length : 0;
  const downvotesCount = c.votes ? c.votes.filter((v: any) => v.voteType === 'DOWNVOTE').length : 0;
  const userVoteObj = currentUserId && c.votes ? c.votes.find((v: any) => v.userId === currentUserId) : null;
  const userVote = userVoteObj ? userVoteObj.voteType : null;
  const activeAssignment = c.assignments && c.assignments.length > 0 ? c.assignments[c.assignments.length - 1] : null;

  const studentName = c.student ? `${c.student.firstName} ${c.student.lastName}` : 'Resident Student';
  const studentRegNo = c.student?.studentId || 'STU-RESIDENT';
  const activeAlloc = c.student?.roomAllocations?.[0];
  const roomNumber = c.room?.roomNumber || activeAlloc?.bed?.room?.roomNumber || '101';
  const hostelName = activeAlloc?.bed?.room?.floor?.block?.hostel?.name || 'Boys Hostel A';

  return {
    id: c.id,
    ticketId: c.ticketNumber,
    ticketNumber: c.ticketNumber,
    studentName,
    studentId: studentRegNo,
    ownerStudentId: c.studentId,
    room: roomNumber,
    hostel: hostelName,
    category: formatCategoryName(c.category),
    priority: formatPriorityName(c.priority),
    status: formatStatusName(c.status),
    title: c.title,
    description: c.description,
    imageUrl: c.imageUrl,
    assignedStaff: activeAssignment?.assignedTo?.name,
    assignedStaffId: activeAssignment?.assignedToId,
    resolutionNotes: c.resolutionNotes,
    sla: c.priority === 'URGENT' || c.priority === 'HIGH' ? '12 Hours' : '24 Hours',
    createdAt: c.createdAt instanceof Date ? c.createdAt.toISOString() : c.createdAt,
    resolvedAt: c.resolvedAt ? (c.resolvedAt instanceof Date ? c.resolvedAt.toISOString() : c.resolvedAt) : undefined,
    votesCount: upvotesCount - downvotesCount,
    upvotesCount,
    downvotesCount,
    userVote,
    hasVoted: Boolean(userVote),
    rating: c.rating
      ? {
          score: c.rating.score,
          comment: c.rating.comment,
          resolutionStatus: c.rating.resolutionStatus,
          createdAt: c.rating.createdAt instanceof Date ? c.rating.createdAt.toISOString() : c.rating.createdAt,
        }
      : undefined,
    resolutionRating: c.rating,
  };
}

/**
 * List complaints with filtering and support voting metadata
 */
export async function listComplaints(params: {
  studentId?: string;
  role?: string;
  category?: string;
  priority?: string;
  status?: string;
  search?: string;
  sortBy?: 'votes' | 'date' | 'priority';
  currentUserId?: string;
} = {}) {
  try {
    const dbComplaints = await prisma.complaint.findMany({
      include: {
        student: {
          include: {
            roomAllocations: {
              where: { status: 'ACTIVE' },
              include: {
                bed: {
                  include: {
                    room: {
                      include: {
                        floor: {
                          include: {
                            block: {
                              include: {
                                hostel: true,
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        room: true,
        assignments: {
          include: {
            assignedTo: true,
          },
        },
        rating: true,
        votes: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (dbComplaints && dbComplaints.length > 0) {
      let formatted = dbComplaints.map((c) => formatDbComplaint(c, params.currentUserId));

      if (params.studentId) {
        formatted = formatted.filter(
          (c) =>
            c.ownerStudentId === params.studentId ||
            c.studentId === params.studentId ||
            (params.currentUserId && c.ownerStudentId === params.currentUserId)
        );
      }

      if (params.category && params.category !== 'All') {
        const norm = params.category.toUpperCase().replace(/\s+/g, '_').replace('/', '_');
        formatted = formatted.filter(
          (c) =>
            c.category.toUpperCase() === norm ||
            formatCategoryName(c.category).toLowerCase() === params.category!.toLowerCase()
        );
      }

      if (params.priority && params.priority !== 'All') {
        formatted = formatted.filter(
          (c) =>
            c.priority.toUpperCase() === params.priority!.toUpperCase() ||
            formatPriorityName(c.priority).toLowerCase() === params.priority!.toLowerCase()
        );
      }

      if (params.status && params.status !== 'All') {
        formatted = formatted.filter(
          (c) =>
            c.status.toUpperCase() === params.status!.toUpperCase().replace(/\s+/g, '_') ||
            formatStatusName(c.status).toLowerCase() === params.status!.toLowerCase()
        );
      }

      if (params.search) {
        const q = params.search.toLowerCase();
        formatted = formatted.filter(
          (c) =>
            c.ticketNumber.toLowerCase().includes(q) ||
            c.title.toLowerCase().includes(q) ||
            c.description.toLowerCase().includes(q) ||
            c.studentName.toLowerCase().includes(q) ||
            c.room.toLowerCase().includes(q)
        );
      }

      if (params.sortBy === 'votes') {
        formatted.sort((a, b) => b.upvotesCount - a.upvotesCount);
      } else {
        formatted.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      }

      return formatted;
    }
  } catch (error) {
    if (!isDemoFallbackAllowed()) {
      throw error;
    }
    console.warn('DB listComplaints query failed, using memory store fallback:', error);
  }

  // Memory fallback
  let list = [...memoryComplaints];

  if (params.studentId) {
    list = list.filter((c) => c.studentId === params.studentId);
  }

  if (params.category && params.category !== 'All') {
    const norm = params.category.toUpperCase().replace(/\s+/g, '_').replace('/', '_');
    list = list.filter(
      (c) =>
        c.category.toUpperCase() === norm ||
        formatCategoryName(c.category).toLowerCase() === params.category!.toLowerCase()
    );
  }

  if (params.priority && params.priority !== 'All') {
    list = list.filter(
      (c) =>
        c.priority.toUpperCase() === params.priority!.toUpperCase() ||
        formatPriorityName(c.priority).toLowerCase() === params.priority!.toLowerCase()
    );
  }

  if (params.status && params.status !== 'All') {
    list = list.filter(
      (c) =>
        c.status.toUpperCase() === params.status!.toUpperCase().replace(/\s+/g, '_') ||
        formatStatusName(c.status).toLowerCase() === params.status!.toLowerCase()
    );
  }

  if (params.search) {
    const q = params.search.toLowerCase();
    list = list.filter(
      (c) =>
        c.ticketNumber.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.studentName.toLowerCase().includes(q) ||
        c.roomNumber.toLowerCase().includes(q)
    );
  }

  if (params.sortBy === 'votes') {
    list.sort((a, b) => {
      const aUp = a.votes.filter((v) => v.voteType === 'UPVOTE').length;
      const bUp = b.votes.filter((v) => v.voteType === 'UPVOTE').length;
      return bUp - aUp;
    });
  } else {
    list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  return list.map((c) => {
    const upvotesCount = c.votes.filter((v) => v.voteType === 'UPVOTE').length;
    const downvotesCount = c.votes.filter((v) => v.voteType === 'DOWNVOTE').length;
    const userVoteObj = params.currentUserId ? c.votes.find((v) => v.userId === params.currentUserId) : null;
    const userVote = userVoteObj ? userVoteObj.voteType : null;

    return {
      id: c.id,
      ticketId: c.ticketNumber,
      ticketNumber: c.ticketNumber,
      studentName: c.studentName,
      studentId: c.studentRegNo,
      ownerStudentId: c.studentId,
      room: c.roomNumber,
      hostel: c.hostelName,
      category: formatCategoryName(c.category),
      priority: formatPriorityName(c.priority),
      status: formatStatusName(c.status),
      title: c.title,
      description: c.description,
      imageUrl: c.imageUrl,
      assignedStaff: c.assignedToName,
      assignedStaffId: c.assignedToId,
      resolutionNotes: c.resolutionNotes,
      sla: c.priority === 'URGENT' || c.priority === 'HIGH' ? '12 Hours' : '24 Hours',
      createdAt: c.createdAt,
      resolvedAt: c.resolvedAt,
      votesCount: upvotesCount - downvotesCount,
      upvotesCount,
      downvotesCount,
      userVote,
      hasVoted: Boolean(userVote),
      rating: c.rating,
      resolutionRating: c.rating,
    };
  });
}

/**
 * Get a single complaint by ID
 */
export async function getComplaintById(id: string, currentUserId?: string) {
  try {
    const c = await prisma.complaint.findFirst({
      where: {
        OR: [{ id }, { ticketNumber: id }],
      },
      include: {
        student: {
          include: {
            roomAllocations: {
              where: { status: 'ACTIVE' },
              include: {
                bed: {
                  include: {
                    room: {
                      include: {
                        floor: {
                          include: {
                            block: {
                              include: {
                                hostel: true,
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        room: true,
        assignments: {
          include: {
            assignedTo: true,
          },
        },
        rating: true,
        votes: true,
      },
    });

    if (c) {
      return formatDbComplaint(c, currentUserId);
    }
  } catch (error) {
    if (!isDemoFallbackAllowed()) {
      throw error;
    }
    console.warn('DB getComplaintById failed, using memory store fallback:', error);
  }

  // Memory fallback
  const c = memoryComplaints.find((item) => item.id === id || item.ticketNumber === id);
  if (!c) return null;

  const upvotesCount = c.votes.filter((v) => v.voteType === 'UPVOTE').length;
  const downvotesCount = c.votes.filter((v) => v.voteType === 'DOWNVOTE').length;
  const userVoteObj = currentUserId ? c.votes.find((v) => v.userId === currentUserId) : null;
  const userVote = userVoteObj ? userVoteObj.voteType : null;

  return {
    id: c.id,
    ticketId: c.ticketNumber,
    studentName: c.studentName,
    studentId: c.studentRegNo,
    ownerStudentId: c.studentId,
    room: c.roomNumber,
    hostel: c.hostelName,
    category: formatCategoryName(c.category),
    priority: formatPriorityName(c.priority),
    status: formatStatusName(c.status),
    title: c.title,
    description: c.description,
    imageUrl: c.imageUrl,
    assignedStaff: c.assignedToName,
    assignedStaffId: c.assignedToId,
    resolutionNotes: c.resolutionNotes,
    sla: c.priority === 'URGENT' || c.priority === 'HIGH' ? '12 Hours' : '24 Hours',
    createdAt: c.createdAt,
    resolvedAt: c.resolvedAt,
    votesCount: upvotesCount - downvotesCount,
    upvotesCount,
    downvotesCount,
    userVote,
    hasVoted: Boolean(userVote),
    rating: c.rating,
  };
}

/**
 * Create a new complaint atomically
 */
export async function createComplaint(
  input: CreateComplaintInput,
  studentProfile?: { name: string; studentId: string; roomNumber?: string; hostelName?: string }
) {
  validateRequiredString(input.title, 'Complaint title');
  validateRequiredString(input.description, 'Complaint description');
  validateRequiredString(input.category, 'Complaint category');

  const normalizedCategory = normalizeComplaintCategory(input.category);
  const normalizedPriority = normalizeComplaintPriority(input.priority || 'MEDIUM');

  try {
    const studentInclude = {
      user: true,
      roomAllocations: {
        where: { status: 'ACTIVE' as const },
        include: {
          bed: {
            include: {
              room: {
                include: {
                  floor: {
                    include: {
                      block: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    };

    let student = input.studentId
      ? await prisma.student.findFirst({
          where: {
            OR: [
              { id: input.studentId },
              { userId: input.studentId },
              { studentId: input.studentId },
            ],
          },
          include: studentInclude,
        })
      : null;

    // Resolve optional location filters ahead of time so staff-filed room/hostel issues
    // can associate with a resident of that room/hostel when no studentId is supplied.
    const matchedHostel = input.hostelId
      ? await prisma.hostel.findFirst({
          where: {
            OR: [
              { id: input.hostelId },
              { code: input.hostelId },
              { name: { contains: input.hostelId, mode: 'insensitive' } },
            ],
          },
        })
      : null;

    const matchedBlock = input.blockId
      ? await prisma.block.findFirst({
          where: {
            OR: [
              { id: input.blockId },
              { code: input.blockId },
              { name: { contains: input.blockId, mode: 'insensitive' } },
            ],
          },
        })
      : null;

    const matchedRoom = input.roomId
      ? await prisma.room.findFirst({
          where: {
            OR: [
              { id: input.roomId },
              { roomNumber: input.roomId },
            ],
            ...(matchedHostel && {
              floor: { block: { hostelId: matchedHostel.id } },
            }),
          },
        })
      : null;

    const isStaffActor =
      input.actor?.role === 'WARDEN' || input.actor?.role === 'SUPER_ADMIN';

    if (!student && !input.studentId && isStaffActor) {
      if (matchedRoom) {
        const roomAlloc = await prisma.roomAllocation.findFirst({
          where: { status: 'ACTIVE', bed: { roomId: matchedRoom.id } },
          include: { student: { include: studentInclude } },
        });
        student = roomAlloc?.student ?? null;
      }

      if (!student && matchedHostel) {
        const hostelAlloc = await prisma.roomAllocation.findFirst({
          where: {
            status: 'ACTIVE',
            bed: { room: { floor: { block: { hostelId: matchedHostel.id } } } },
          },
          include: { student: { include: studentInclude } },
        });
        student = hostelAlloc?.student ?? null;
      }

      if (!student) {
        student = await prisma.student.findFirst({
          include: studentInclude,
          orderBy: { createdAt: 'asc' },
        });
      }
    }

    if (student) {
      const activeAlloc = student.roomAllocations[0];

      const targetRoomId =
        matchedRoom?.id || activeAlloc?.bed?.roomId || null;
      const targetHostelId =
        matchedHostel?.id || activeAlloc?.bed?.room?.floor?.block?.hostelId || null;
      const targetBlockId =
        matchedBlock?.id || activeAlloc?.bed?.room?.floor?.blockId || null;

      // Verify voter outside the interactive transaction to minimize round-trips
      const candidateVoteUserId = input.actor?.userId || student.userId;
      const validVoter = candidateVoteUserId
        ? await prisma.user.findUnique({
            where: { id: candidateVoteUserId },
            select: { id: true },
          })
        : null;

      const actorName =
        input.actor?.name ||
        student.user?.name ||
        `${student.firstName} ${student.lastName}`;
      const actorRole = input.actor?.role || 'STUDENT';
      const actorUserId = input.actor?.userId || student.userId;

      const createdComplaint = await prisma.$transaction(
        async (tx) => {
          const existingTickets = await tx.complaint.findMany({
            select: { ticketNumber: true },
          });
          const maxTicketNum = existingTickets.reduce((max, t) => {
            const parsed = Number.parseInt(t.ticketNumber.replace(/^TKT-/i, ''), 10);
            return Number.isFinite(parsed) && parsed > max ? parsed : max;
          }, 1040);
          const ticketNumber = `TKT-${maxTicketNum + 1}`;

          const complaint = await tx.complaint.create({
            data: {
              ticketNumber,
              studentId: student.id,
              hostelId: targetHostelId,
              blockId: targetBlockId,
              roomId: targetRoomId,
              category: normalizedCategory,
              priority: normalizedPriority,
              title: input.title.trim(),
              description: input.description.trim(),
              imageUrl: input.imageUrl || null,
              status: 'OPEN',
              ...(validVoter && {
                votes: {
                  create: {
                    userId: validVoter.id,
                    voteType: 'UPVOTE',
                  },
                },
              }),
            },
          });

          await logAuditEventTx(
            tx,
            'COMPLAINT_CREATED',
            actorName,
            actorRole,
            `Created ticket ${ticketNumber}: ${complaint.title}`,
            actorUserId
          );

          return complaint;
        },
        { maxWait: 10000, timeout: 15000 }
      );

      return await getComplaintById(
        createdComplaint.id,
        input.actor?.userId || student.userId
      );
    }
  } catch (error) {
    if (!isDemoFallbackAllowed()) {
      throw error;
    }
    console.warn('DB createComplaint failed, using memory store fallback:', error);
  }

  if (!isDemoFallbackAllowed()) {
    throw new NotFoundError(
      input.studentId
        ? `Student with ID ${input.studentId} not found in database.`
        : 'No resident student record found to associate with this complaint.'
    );
  }

  // Memory fallback
  ticketCounter++;
  const ticketNumber = `TKT-${ticketCounter}`;

  const newComp: MemoryComplaint = {
    id: `comp-${ticketCounter}`,
    ticketNumber,
    studentId: input.studentId || input.actor?.userId || 'demo-student-01',
    studentName: studentProfile?.name || 'Rahul Kumar',
    studentRegNo: studentProfile?.studentId || 'STU2024012',
    hostelId: input.hostelId || 'hostel-bha',
    hostelName: studentProfile?.hostelName || 'Boys Hostel A',
    roomId: input.roomId || 'room-101',
    roomNumber: studentProfile?.roomNumber || '101',
    category: normalizedCategory,
    priority: normalizedPriority,
    status: 'OPEN',
    title: input.title.trim(),
    description: input.description.trim(),
    imageUrl: input.imageUrl,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    votes: [{ userId: input.actor?.userId || input.studentId || 'demo-student-01', voteType: 'UPVOTE' }],
  };

  memoryComplaints.unshift(newComp);
  return getComplaintById(newComp.id, input.actor?.userId || input.studentId);
}

/**
 * Update complaint details, status, maintenance assignment atomically
 */
export async function updateComplaint(
  id: string,
  input: UpdateComplaintInput,
  actor: { role: string; userId: string; name?: string }
) {
  try {
    const comp = await prisma.complaint.findFirst({
      where: { OR: [{ id }, { ticketNumber: id }] },
      include: {
        student: { include: { user: true } },
        assignments: true,
      },
    });

    if (comp) {
      // Permission checks
      if (actor.role === 'STUDENT') {
        const isOwner =
          comp.studentId === actor.userId ||
          comp.student.userId === actor.userId ||
          comp.student.studentId === actor.userId;
        if (!isOwner) {
          return { error: "You are not authorized to modify another student's complaint." };
        }
        if (input.status && input.status.toUpperCase() === 'CLOSED' && comp.status === 'RESOLVED') {
          // Allowed closing
        } else if (comp.status === 'OPEN') {
          // Allowed editing
        } else if (input.status && input.status.toUpperCase() !== comp.status) {
          return { error: 'Students can only close resolved complaints or edit open tickets.' };
        }
      } else if (actor.role === 'MAINTENANCE') {
        if (input.status) {
          const target = input.status.toUpperCase().replace(/\s+/g, '_');
          if (target !== 'IN_PROGRESS' && target !== 'RESOLVED') {
            return { error: 'Maintenance staff can only transition tickets to In Progress or Resolved.' };
          }
        }
      } else if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'WARDEN') {
        return { error: 'Your role is not authorized to update complaints.' };
      }

      const updated = await prisma.$transaction(async (tx) => {
        let newStatus = comp.status;
        let resolvedAt = comp.resolvedAt;

        if (actor.role === 'STUDENT') {
          if (input.status && input.status.toUpperCase() === 'CLOSED' && comp.status === 'RESOLVED') {
            newStatus = 'CLOSED';
          }
        } else if (actor.role === 'MAINTENANCE') {
          if (input.status) {
            const target = input.status.toUpperCase().replace(/\s+/g, '_') as ComplaintStatus;
            newStatus = target;
            if (target === 'RESOLVED') resolvedAt = new Date();
          }
        } else if (actor.role === 'SUPER_ADMIN' || actor.role === 'WARDEN') {
          if (input.status) {
            newStatus = input.status.toUpperCase().replace(/\s+/g, '_') as ComplaintStatus;
            if (newStatus === 'RESOLVED' && !resolvedAt) resolvedAt = new Date();
          }
          if (input.assignedToId && (comp.status === 'OPEN' || comp.status === 'UNDER_REVIEW')) {
            newStatus = 'ASSIGNED';
          }
        }

        const complaintUpdated = await tx.complaint.update({
          where: { id: comp.id },
          data: {
            status: newStatus,
            resolvedAt,
            ...(input.title && actor.role === 'STUDENT' && comp.status === 'OPEN' && { title: input.title.trim() }),
            ...(input.description && actor.role === 'STUDENT' && comp.status === 'OPEN' && { description: input.description.trim() }),
            ...(input.resolutionNotes && { resolutionNotes: input.resolutionNotes.trim() }),
          },
        });

        if (input.assignedToId && (actor.role === 'SUPER_ADMIN' || actor.role === 'WARDEN')) {
          const assignedUser = await tx.user.findFirst({
            where: {
              OR: [
                { id: input.assignedToId },
                { email: input.assignedToId },
                { role: 'MAINTENANCE' },
              ],
            },
          });

          if (assignedUser) {
            await tx.maintenanceAssignment.create({
              data: {
                complaintId: comp.id,
                assignedToId: assignedUser.id,
              },
            });
          }
        }

        if (actor.role === 'MAINTENANCE' && newStatus === 'RESOLVED') {
          const lastAssignment = comp.assignments[comp.assignments.length - 1];
          if (lastAssignment && !lastAssignment.completedAt) {
            await tx.maintenanceAssignment.update({
              where: { id: lastAssignment.id },
              data: { completedAt: new Date() },
            });
          }
        }

        await logAuditEventTx(
          tx,
          'COMPLAINT_UPDATED',
          actor.name || 'System Operator',
          actor.role,
          `Updated ticket ${comp.ticketNumber} status to ${newStatus}`,
          actor.userId
        );

        return complaintUpdated;
      });

      const formatted = await getComplaintById(updated.id, actor.userId);
      return { success: true, complaint: formatted };
    }
  } catch (error) {
    if (!isDemoFallbackAllowed()) {
      throw error;
    }
    console.warn('DB updateComplaint failed, using memory store fallback:', error);
  }

  // Memory fallback
  const c = memoryComplaints.find((item) => item.id === id || item.ticketNumber === id);
  if (!c) {
    if (!isDemoFallbackAllowed()) {
      throw new NotFoundError(`Complaint ${id} not found.`);
    }
    return { error: 'Complaint not found.' };
  }

  if (actor.role === 'STUDENT') {
    if (c.studentId !== actor.userId) {
      return { error: "You are not authorized to modify another student's complaint." };
    }
    if (input.status && input.status.toUpperCase() === 'CLOSED' && c.status === 'RESOLVED') {
      c.status = 'CLOSED';
    } else if (c.status === 'OPEN') {
      if (input.title) c.title = input.title;
      if (input.description) c.description = input.description;
    } else if (input.status && input.status.toUpperCase() !== c.status) {
      return { error: 'Students can only close resolved complaints or edit open tickets.' };
    }
  } else if (actor.role === 'MAINTENANCE') {
    if (input.status) {
      const targetStatus = input.status.toUpperCase().replace(/\s+/g, '_');
      if (targetStatus === 'IN_PROGRESS' || targetStatus === 'RESOLVED') {
        c.status = targetStatus;
        if (targetStatus === 'RESOLVED') {
          c.resolvedAt = new Date().toISOString();
        }
      }
    }
    if (input.resolutionNotes) {
      c.resolutionNotes = input.resolutionNotes;
    }
  } else if (actor.role === 'SUPER_ADMIN' || actor.role === 'WARDEN') {
    if (input.status) {
      c.status = input.status.toUpperCase().replace(/\s+/g, '_');
      if (c.status === 'RESOLVED' && !c.resolvedAt) {
        c.resolvedAt = new Date().toISOString();
      }
    }
    if (input.assignedToId) {
      c.assignedToId = input.assignedToId;
      c.assignedToName =
        input.assignedToId === 'demo-maintenance-01' ? 'Suresh Kumar (Electrician)' : 'Assigned Technician';
      if (c.status === 'OPEN' || c.status === 'UNDER_REVIEW') {
        c.status = 'ASSIGNED';
      }
    }
    if (input.resolutionNotes) {
      c.resolutionNotes = input.resolutionNotes;
    }
  } else {
    return { error: 'Your role is not authorized to update complaints.' };
  }

  c.updatedAt = new Date().toISOString();
  return { success: true, complaint: await getComplaintById(c.id) };
}

/**
 * Add or change a vote on a complaint (UPVOTE / DOWNVOTE) atomically
 */
export async function voteComplaint(
  complaintId: string,
  userId: string,
  voteType: VoteType = 'UPVOTE'
) {
  try {
    const comp = await prisma.complaint.findFirst({
      where: { OR: [{ id: complaintId }, { ticketNumber: complaintId }] },
    });

    if (comp) {
      const existingVote = await prisma.complaintVote.findUnique({
        where: {
          complaintId_userId: {
            complaintId: comp.id,
            userId,
          },
        },
      });

      if (existingVote) {
        if (existingVote.voteType === voteType) {
          return {
            error: `You have already ${voteType.toLowerCase()}d this complaint.`,
            alreadyVoted: true,
            userVote: existingVote.voteType,
            hasVoted: true,
          };
        }
        await prisma.complaintVote.update({
          where: { id: existingVote.id },
          data: { voteType },
        });
      } else {
        await prisma.complaintVote.create({
          data: {
            complaintId: comp.id,
            userId,
            voteType,
          },
        });
      }

      const allVotes = await prisma.complaintVote.findMany({
        where: { complaintId: comp.id },
      });

      const upvotesCount = allVotes.filter((v) => v.voteType === 'UPVOTE').length;
      const downvotesCount = allVotes.filter((v) => v.voteType === 'DOWNVOTE').length;

      return {
        success: true,
        votesCount: upvotesCount - downvotesCount,
        upvotesCount,
        downvotesCount,
        userVote: voteType,
        hasVoted: true,
      };
    }
  } catch (error) {
    if (!isDemoFallbackAllowed()) {
      throw error;
    }
    console.warn('DB voteComplaint failed, using memory store fallback:', error);
  }

  // Memory fallback
  const c = memoryComplaints.find((item) => item.id === complaintId || item.ticketNumber === complaintId);
  if (!c) {
    if (!isDemoFallbackAllowed()) {
      throw new NotFoundError(`Complaint ${complaintId} not found.`);
    }
    return { error: 'Complaint not found.' };
  }

  const existingVoteIndex = c.votes.findIndex((v) => v.userId === userId);

  if (existingVoteIndex >= 0) {
    const existing = c.votes[existingVoteIndex];
    if (existing.voteType === voteType) {
      return {
        error: `You have already ${voteType.toLowerCase()}d this complaint.`,
        alreadyVoted: true,
        userVote: existing.voteType,
        hasVoted: true,
      };
    }
    c.votes[existingVoteIndex].voteType = voteType;
  } else {
    c.votes.push({ userId, voteType });
  }

  const upvotesCount = c.votes.filter((v) => v.voteType === 'UPVOTE').length;
  const downvotesCount = c.votes.filter((v) => v.voteType === 'DOWNVOTE').length;

  return {
    success: true,
    votesCount: upvotesCount - downvotesCount,
    upvotesCount,
    downvotesCount,
    userVote: voteType,
    hasVoted: true,
  };
}

/**
 * Remove a vote from a complaint
 */
export async function removeVoteComplaint(complaintId: string, userId: string) {
  try {
    const comp = await prisma.complaint.findFirst({
      where: { OR: [{ id: complaintId }, { ticketNumber: complaintId }] },
    });

    if (comp) {
      const existingVote = await prisma.complaintVote.findUnique({
        where: {
          complaintId_userId: {
            complaintId: comp.id,
            userId,
          },
        },
      });

      if (!existingVote) {
        return { error: 'You have not voted on this complaint.' };
      }

      await prisma.complaintVote.delete({
        where: { id: existingVote.id },
      });

      const allVotes = await prisma.complaintVote.findMany({
        where: { complaintId: comp.id },
      });

      const upvotesCount = allVotes.filter((v) => v.voteType === 'UPVOTE').length;
      const downvotesCount = allVotes.filter((v) => v.voteType === 'DOWNVOTE').length;

      return {
        success: true,
        votesCount: upvotesCount - downvotesCount,
        upvotesCount,
        downvotesCount,
        userVote: null,
        hasVoted: false,
      };
    }
  } catch (error) {
    if (!isDemoFallbackAllowed()) {
      throw error;
    }
    console.warn('DB removeVoteComplaint failed, using memory store fallback:', error);
  }

  // Memory fallback
  const c = memoryComplaints.find((item) => item.id === complaintId || item.ticketNumber === complaintId);
  if (!c) {
    if (!isDemoFallbackAllowed()) {
      throw new NotFoundError(`Complaint ${complaintId} not found.`);
    }
    return { error: 'Complaint not found.' };
  }

  const existingVoteIndex = c.votes.findIndex((v) => v.userId === userId);
  if (existingVoteIndex === -1) {
    return { error: 'You have not voted on this complaint.' };
  }

  c.votes.splice(existingVoteIndex, 1);

  const upvotesCount = c.votes.filter((v) => v.voteType === 'UPVOTE').length;
  const downvotesCount = c.votes.filter((v) => v.voteType === 'DOWNVOTE').length;

  return {
    success: true,
    votesCount: upvotesCount - downvotesCount,
    upvotesCount,
    downvotesCount,
    userVote: null,
    hasVoted: false,
  };
}

/**
 * Rate a resolved complaint (1 to 5 stars + optional comment)
 */
export async function rateComplaint(
  complaintId: string,
  studentId: string,
  input: RateComplaintInput
) {
  const score = Math.round(Number(input.score));
  if (isNaN(score) || score < 1 || score > 5) {
    return { error: 'Rating score must be an integer between 1 and 5 stars.' };
  }

  try {
    const comp = await prisma.complaint.findFirst({
      where: { OR: [{ id: complaintId }, { ticketNumber: complaintId }] },
      include: {
        student: { include: { user: true } },
        rating: true,
      },
    });

    if (comp) {
      const isOwner =
        comp.studentId === studentId ||
        comp.student.userId === studentId ||
        comp.student.studentId === studentId;
      if (!isOwner) {
        return { error: 'Only the student who submitted the complaint can rate its resolution.' };
      }

      if (comp.status !== 'RESOLVED' && comp.status !== 'CLOSED') {
        return { error: 'Resolution rating is only available after the complaint has been marked as Resolved.' };
      }

      if (comp.rating) {
        return { error: 'You have already submitted a rating for this resolution.' };
      }

      const rating = await prisma.$transaction(async (tx) => {
        const createdRating = await tx.complaintRating.create({
          data: {
            complaintId: comp.id,
            studentId: comp.studentId,
            score,
            resolutionStatus: (input.resolutionStatus as ResolutionStatus) || 'FULLY_RESOLVED',
            comment: input.comment?.trim() || null,
          },
        });

        await logAuditEventTx(
          tx,
          'COMPLAINT_RATED',
          comp.student.user?.name || `${comp.student.firstName} ${comp.student.lastName}`,
          'STUDENT',
          `Rated ticket ${comp.ticketNumber} resolution: ${score}/5 stars`,
          comp.student.userId
        );

        return createdRating;
      });

      return {
        success: true,
        rating: {
          score: rating.score,
          comment: rating.comment || undefined,
          resolutionStatus: rating.resolutionStatus,
          createdAt: rating.createdAt.toISOString(),
        },
      };
    }
  } catch (error) {
    if (!isDemoFallbackAllowed()) {
      throw error;
    }
    console.warn('DB rateComplaint failed, using memory store fallback:', error);
  }

  // Memory fallback
  const c = memoryComplaints.find((item) => item.id === complaintId || item.ticketNumber === complaintId);
  if (!c) {
    if (!isDemoFallbackAllowed()) {
      throw new NotFoundError(`Complaint ${complaintId} not found.`);
    }
    return { error: 'Complaint not found.' };
  }

  if (c.studentId !== studentId) {
    return { error: 'Only the student who submitted the complaint can rate its resolution.' };
  }

  if (c.status !== 'RESOLVED' && c.status !== 'CLOSED') {
    return { error: 'Resolution rating is only available after the complaint has been marked as Resolved.' };
  }

  if (c.rating) {
    return { error: 'You have already submitted a rating for this resolution.' };
  }

  c.rating = {
    score,
    comment: input.comment?.trim(),
    resolutionStatus: input.resolutionStatus || 'FULLY_RESOLVED',
    createdAt: new Date().toISOString(),
  };

  return { success: true, rating: c.rating };
}
