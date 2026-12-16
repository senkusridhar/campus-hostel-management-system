import { prisma } from '@/lib/db/prisma';
import { FeedbackCategory } from '@prisma/client';
import { MonthlyFeedbackRecord, FeedbackAnalyticsData } from '@/types';
import { listComplaints } from './complaint-service';
import {
  isDemoFallbackAllowed,
  ValidationError,
  NotFoundError,
  ConflictError,
  logAuditEventTx,
} from './service-helpers';

export interface SubmitMonthlyFeedbackInput {
  studentId: string;
  studentName?: string;
  hostelId?: string;
  hostelName?: string;
  month: number;
  year: number;
  generalComment?: string;
  isAnonymous?: boolean;
  ratings: {
    category: string;
    criterion: string;
    rating: number;
  }[];
}

// Memory store for monthly feedback submissions
const memoryFeedbacks: MonthlyFeedbackRecord[] = [
  {
    id: 'fb-2026-09-01',
    studentId: 'demo-student-02',
    studentName: 'Vikram Singh',
    hostelId: 'hostel-bha',
    hostelName: 'Boys Hostel A',
    month: 9,
    year: 2026,
    generalComment: 'Mess breakfast quality has improved. Night study hall air conditioning needs filter cleaning.',
    isAnonymous: false,
    createdAt: new Date(Date.now() - 15 * 24 * 3600 * 1000).toISOString(),
    ratings: [
      { category: 'FOOD', criterion: 'Food Quality', rating: 4 },
      { category: 'FOOD', criterion: 'Food Taste', rating: 4 },
      { category: 'FOOD', criterion: 'Mess Hygiene', rating: 4 },
      { category: 'STAFF', criterion: 'Staff Behaviour', rating: 5 },
      { category: 'CLEANLINESS', criterion: 'Hostel Cleanliness', rating: 4 },
      { category: 'SECURITY', criterion: 'Security', rating: 5 },
      { category: 'MAINTENANCE', criterion: 'Maintenance', rating: 4 },
      { category: 'EXPERIENCE', criterion: 'Overall Hostel Experience', rating: 4 },
      { category: 'STAFF', criterion: 'Staff Responsiveness', rating: 4 },
      { category: 'STAFF', criterion: 'Staff Helpfulness', rating: 5 },
      { category: 'STAFF', criterion: 'Staff Professionalism', rating: 5 },
    ],
  },
  {
    id: 'fb-2026-09-02',
    studentId: 'demo-student-03',
    studentName: 'Amit Sharma',
    hostelId: 'hostel-bha',
    hostelName: 'Boys Hostel A',
    month: 9,
    year: 2026,
    generalComment: 'Wi-Fi connectivity in block B needs higher bandwidth during evening hours.',
    isAnonymous: true,
    createdAt: new Date(Date.now() - 12 * 24 * 3600 * 1000).toISOString(),
    ratings: [
      { category: 'FOOD', criterion: 'Food Quality', rating: 4 },
      { category: 'FOOD', criterion: 'Food Taste', rating: 3 },
      { category: 'FOOD', criterion: 'Mess Hygiene', rating: 5 },
      { category: 'STAFF', criterion: 'Staff Behaviour', rating: 4 },
      { category: 'CLEANLINESS', criterion: 'Hostel Cleanliness', rating: 4 },
      { category: 'SECURITY', criterion: 'Security', rating: 4 },
      { category: 'MAINTENANCE', criterion: 'Maintenance', rating: 3 },
      { category: 'EXPERIENCE', criterion: 'Overall Hostel Experience', rating: 4 },
      { category: 'STAFF', criterion: 'Staff Responsiveness', rating: 4 },
      { category: 'STAFF', criterion: 'Staff Helpfulness', rating: 4 },
      { category: 'STAFF', criterion: 'Staff Professionalism', rating: 4 },
    ],
  },
  {
    id: 'fb-2026-10-01',
    studentId: 'demo-student-04',
    studentName: 'Priya Sharma',
    hostelId: 'hostel-gha',
    hostelName: 'Girls Hostel A',
    month: 10,
    year: 2026,
    generalComment: 'Cleanliness in common corridors is very well maintained by housekeeping staff.',
    isAnonymous: true,
    createdAt: new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString(),
    ratings: [
      { category: 'FOOD', criterion: 'Food Quality', rating: 5 },
      { category: 'FOOD', criterion: 'Food Taste', rating: 4 },
      { category: 'FOOD', criterion: 'Mess Hygiene', rating: 5 },
      { category: 'STAFF', criterion: 'Staff Behaviour', rating: 5 },
      { category: 'CLEANLINESS', criterion: 'Hostel Cleanliness', rating: 5 },
      { category: 'SECURITY', criterion: 'Security', rating: 5 },
      { category: 'MAINTENANCE', criterion: 'Maintenance', rating: 4 },
      { category: 'EXPERIENCE', criterion: 'Overall Hostel Experience', rating: 5 },
      { category: 'STAFF', criterion: 'Staff Responsiveness', rating: 5 },
      { category: 'STAFF', criterion: 'Staff Helpfulness', rating: 5 },
      { category: 'STAFF', criterion: 'Staff Professionalism', rating: 5 },
    ],
  },
];

function normalizeFeedbackCategory(cat: string): FeedbackCategory {
  const normalized = cat.toUpperCase().trim();
  const valid: FeedbackCategory[] = [
    'FOOD',
    'STAFF',
    'MAINTENANCE',
    'CLEANLINESS',
    'FACILITIES',
    'SECURITY',
    'EXPERIENCE',
    'GENERAL',
  ];
  return valid.includes(normalized as FeedbackCategory) ? (normalized as FeedbackCategory) : 'GENERAL';
}

/**
 * Submit monthly feedback (1 submission per student per month/year) atomically
 */
export async function submitMonthlyFeedback(input: SubmitMonthlyFeedbackInput) {
  const month = Number(input.month);
  const year = Number(input.year);

  if (isNaN(month) || month < 1 || month > 12) {
    return { error: 'Month must be between 1 and 12.' };
  }

  if (isNaN(year) || year < 2020 || year > 2100) {
    return { error: 'Year is invalid.' };
  }

  if (!input.ratings || !Array.isArray(input.ratings) || input.ratings.length === 0) {
    return { error: 'Feedback ratings are required.' };
  }

  // Validate all ratings are 1-5
  for (const r of input.ratings) {
    const val = Number(r.rating);
    if (isNaN(val) || val < 1 || val > 5) {
      return { error: `Rating for "${r.criterion}" must be an integer between 1 and 5 stars.` };
    }
  }

  try {
    const student = await prisma.student.findFirst({
      where: {
        OR: [
          { id: input.studentId },
          { userId: input.studentId },
          { studentId: input.studentId },
        ],
      },
      include: {
        user: true,
      },
    });

    if (student) {
      const existing = await prisma.monthlyFeedback.findUnique({
        where: {
          studentId_month_year: {
            studentId: student.id,
            month,
            year,
          },
        },
      });

      if (existing) {
        return {
          error: `You have already submitted monthly feedback for ${month}/${year}. Only one submission is permitted per month.`,
        };
      }

      // Resolve hostelId to valid FK
      let resolvedHostelId: string | null = null;
      if (input.hostelId) {
        const hostelMatch = await prisma.hostel.findFirst({
          where: {
            OR: [
              { id: input.hostelId },
              { code: input.hostelId },
              { name: { contains: input.hostelId, mode: 'insensitive' } },
            ],
          },
        });
        resolvedHostelId = hostelMatch?.id || null;
      }

      const created = await prisma.$transaction(async (tx) => {
        const feedback = await tx.monthlyFeedback.create({
          data: {
            studentId: student.id,
            hostelId: resolvedHostelId,
            month,
            year,
            generalComment: input.generalComment?.trim() || null,
            isAnonymous: Boolean(input.isAnonymous),
            ratings: {
              create: input.ratings.map((r) => ({
                category: normalizeFeedbackCategory(r.category),
                criterion: r.criterion,
                rating: Math.round(Number(r.rating)),
              })),
            },
          },
          include: {
            ratings: true,
          },
        });

        await logAuditEventTx(
          tx,
          'FEEDBACK_SUBMISSION',
          Boolean(input.isAnonymous) ? 'Anonymous Resident' : `${student.firstName} ${student.lastName}`,
          'STUDENT',
          `Submitted monthly feedback for ${month}/${year}`,
          student.userId
        );

        return feedback;
      });

      const avgRating =
        created.ratings.length > 0
          ? Number((created.ratings.reduce((sum, r) => sum + r.rating, 0) / created.ratings.length).toFixed(2))
          : 4.0;

      const displayStudentId =
        student.user?.email === 'student@campushms.local' || student.studentId === 'STU2024012'
          ? 'demo-student-01'
          : student.studentId;

      return {
        success: true,
        feedback: {
          id: created.id,
          studentId: displayStudentId,
          studentName: Boolean(input.isAnonymous) ? 'Anonymous Student' : `${student.firstName} ${student.lastName}`,
          hostelId: created.hostelId || 'hostel-bha',
          hostelName: input.hostelName || 'Boys Hostel A',
          month: created.month,
          year: created.year,
          generalComment: created.generalComment || undefined,
          isAnonymous: created.isAnonymous,
          createdAt: created.createdAt.toISOString(),
          ratings: created.ratings.map((r) => ({
            category: r.category,
            criterion: r.criterion,
            rating: r.rating,
          })),
          averageRating: avgRating,
        },
      };
    }
  } catch (error) {
    if (!isDemoFallbackAllowed()) {
      throw error;
    }
    console.warn('DB submitMonthlyFeedback failed, using memory store fallback:', error);
  }

  if (!isDemoFallbackAllowed()) {
    throw new NotFoundError(`Student ${input.studentId} not found in database.`);
  }

  // Memory fallback
  const existing = memoryFeedbacks.find(
    (f) => f.studentId === input.studentId && f.month === month && f.year === year
  );

  if (existing) {
    return {
      error: `You have already submitted monthly feedback for ${month}/${year}. Only one submission is permitted per month.`,
    };
  }

  const newRecord: MonthlyFeedbackRecord = {
    id: `fb-${year}-${String(month).padStart(2, '0')}-${Date.now().toString().slice(-4)}`,
    studentId: input.studentId,
    studentName: input.studentName || 'Demo Student',
    hostelId: input.hostelId || 'hostel-bha',
    hostelName: input.hostelName || 'Boys Hostel A',
    month,
    year,
    generalComment: input.generalComment?.trim(),
    isAnonymous: Boolean(input.isAnonymous),
    createdAt: new Date().toISOString(),
    ratings: input.ratings.map((r) => ({
      category: r.category,
      criterion: r.criterion,
      rating: Math.round(Number(r.rating)),
    })),
  };

  memoryFeedbacks.unshift(newRecord);
  const avgRating =
    newRecord.ratings.length > 0
      ? Number((newRecord.ratings.reduce((sum, r) => sum + r.rating, 0) / newRecord.ratings.length).toFixed(2))
      : 4.0;

  return { success: true, feedback: { ...newRecord, averageRating: avgRating } };
}

/**
 * Get monthly feedbacks list
 */
export async function getMonthlyFeedbacks(params: {
  studentId?: string;
  role?: string;
  month?: number;
  year?: number;
  hostelId?: string;
}) {
  try {
    const dbFeedbacks = await prisma.monthlyFeedback.findMany({
      include: {
        student: true,
        ratings: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (dbFeedbacks && dbFeedbacks.length > 0) {
      let list = dbFeedbacks.map((f) => ({
        id: f.id,
        studentId: f.studentId,
        studentName: f.isAnonymous ? 'Anonymous Student' : `${f.student.firstName} ${f.student.lastName}`,
        hostelId: f.hostelId || 'hostel-bha',
        hostelName: 'Boys Hostel A',
        month: f.month,
        year: f.year,
        generalComment: f.generalComment || undefined,
        isAnonymous: f.isAnonymous,
        createdAt: f.createdAt.toISOString(),
        ratings: f.ratings.map((r) => ({
          category: r.category,
          criterion: r.criterion,
          rating: r.rating,
        })),
      }));

      if (params.studentId && params.role === 'STUDENT') {
        list = list.filter((f) => f.studentId === params.studentId);
      }

      if (params.month) {
        list = list.filter((f) => f.month === Number(params.month));
      }

      if (params.year) {
        list = list.filter((f) => f.year === Number(params.year));
      }

      if (params.hostelId && params.hostelId !== 'All') {
        list = list.filter((f) => f.hostelId === params.hostelId);
      }

      return list;
    }
  } catch (error) {
    if (!isDemoFallbackAllowed()) {
      throw error;
    }
    console.warn('DB getMonthlyFeedbacks query failed, using memory store fallback:', error);
  }

  // Memory fallback
  let list = [...memoryFeedbacks];

  if (params.studentId && params.role === 'STUDENT') {
    list = list.filter((f) => f.studentId === params.studentId);
  }

  if (params.month) {
    list = list.filter((f) => f.month === Number(params.month));
  }

  if (params.year) {
    list = list.filter((f) => f.year === Number(params.year));
  }

  if (params.hostelId && params.hostelId !== 'All') {
    list = list.filter((f) => f.hostelId === params.hostelId);
  }

  return list.map((f) => ({
    id: f.id,
    studentId: f.studentId,
    studentName: f.isAnonymous ? 'Anonymous Student' : f.studentName,
    hostelId: f.hostelId,
    hostelName: f.hostelName,
    month: f.month,
    year: f.year,
    generalComment: f.generalComment,
    isAnonymous: f.isAnonymous,
    createdAt: f.createdAt,
    ratings: f.ratings,
  }));
}

/**
 * Compute monthly feedback analytics for Admin & Warden
 */
export async function getMonthlyFeedbackAnalytics(params: {
  month?: number;
  year?: number;
  hostelId?: string;
} = {}): Promise<FeedbackAnalyticsData> {
  const currentMonth = params.month ? Number(params.month) : 10;
  const currentYear = params.year ? Number(params.year) : 2026;

  let allFeedbacks: MonthlyFeedbackRecord[] = [];

  try {
    const dbFeedbacks = await prisma.monthlyFeedback.findMany({
      include: {
        student: true,
        ratings: true,
      },
    });

    if (dbFeedbacks && dbFeedbacks.length > 0) {
      allFeedbacks = dbFeedbacks.map((f) => ({
        id: f.id,
        studentId: f.studentId,
        studentName: f.isAnonymous ? 'Anonymous Student' : `${f.student.firstName} ${f.student.lastName}`,
        hostelId: f.hostelId || 'hostel-bha',
        hostelName: 'Boys Hostel A',
        month: f.month,
        year: f.year,
        generalComment: f.generalComment || undefined,
        isAnonymous: f.isAnonymous,
        createdAt: f.createdAt.toISOString(),
        ratings: f.ratings.map((r) => ({
          category: r.category,
          criterion: r.criterion,
          rating: r.rating,
        })),
      }));
    }
  } catch (error) {
    console.warn('DB getMonthlyFeedbackAnalytics query failed, falling back:', error);
  }

  if (allFeedbacks.length === 0) {
    allFeedbacks = [...memoryFeedbacks];
  }

  let feedbacks = allFeedbacks.filter((f) => f.month === currentMonth && f.year === currentYear);

  if (params.hostelId && params.hostelId !== 'All') {
    feedbacks = feedbacks.filter((f) => f.hostelId === params.hostelId);
  }

  const allHostelFeedbacks =
    feedbacks.length > 0 ? feedbacks : allFeedbacks.filter((f) => f.year === currentYear);

  const categoryTotals: Record<string, { sum: number; count: number }> = {
    'Food Quality': { sum: 0, count: 0 },
    'Food Taste': { sum: 0, count: 0 },
    'Mess Hygiene': { sum: 0, count: 0 },
    'Staff Behaviour': { sum: 0, count: 0 },
    'Hostel Cleanliness': { sum: 0, count: 0 },
    'Security': { sum: 0, count: 0 },
    'Maintenance': { sum: 0, count: 0 },
    'Overall Hostel Experience': { sum: 0, count: 0 },
  };

  const staffTotals: Record<string, { sum: number; count: number }> = {
    Behaviour: { sum: 0, count: 0 },
    Responsiveness: { sum: 0, count: 0 },
    Helpfulness: { sum: 0, count: 0 },
    Professionalism: { sum: 0, count: 0 },
  };

  const distribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let allRatingsSum = 0;
  let allRatingsCount = 0;

  for (const f of allHostelFeedbacks) {
    for (const r of f.ratings) {
      const score = r.rating;
      if (distribution[score] !== undefined) {
        distribution[score]++;
      }
      allRatingsSum += score;
      allRatingsCount++;

      if (categoryTotals[r.criterion]) {
        categoryTotals[r.criterion].sum += score;
        categoryTotals[r.criterion].count++;
      } else {
        if (r.criterion.includes('Behaviour') && staffTotals['Behaviour']) {
          staffTotals['Behaviour'].sum += score;
          staffTotals['Behaviour'].count++;
        }
        if (r.criterion.includes('Responsiveness') && staffTotals['Responsiveness']) {
          staffTotals['Responsiveness'].sum += score;
          staffTotals['Responsiveness'].count++;
        }
        if (r.criterion.includes('Helpfulness') && staffTotals['Helpfulness']) {
          staffTotals['Helpfulness'].sum += score;
          staffTotals['Helpfulness'].count++;
        }
        if (r.criterion.includes('Professionalism') && staffTotals['Professionalism']) {
          staffTotals['Professionalism'].sum += score;
          staffTotals['Professionalism'].count++;
        }
      }
    }
  }

  const categoryAverages: Record<string, number> = {};
  for (const [key, val] of Object.entries(categoryTotals)) {
    categoryAverages[key] = val.count > 0 ? Number((val.sum / val.count).toFixed(1)) : 4.0;
  }

  const staffAverages: Record<string, number> = {};
  for (const [key, val] of Object.entries(staffTotals)) {
    staffAverages[key] = val.count > 0 ? Number((val.sum / val.count).toFixed(1)) : 4.5;
  }

  const overallAverage =
    allRatingsCount > 0 ? Number((allRatingsSum / allRatingsCount).toFixed(1)) : 4.2;

  const recentComments = allHostelFeedbacks
    .filter((f) => Boolean(f.generalComment))
    .map((f) => {
      const avg =
        f.ratings.length > 0
          ? Number((f.ratings.reduce((acc, r) => acc + r.rating, 0) / f.ratings.length).toFixed(1))
          : 4.0;
      return {
        id: f.id,
        comment: f.generalComment!,
        isAnonymous: f.isAnonymous,
        studentName: f.isAnonymous ? 'Anonymous Resident' : f.studentName,
        createdAt: f.createdAt,
        overallScore: avg,
      };
    });

  const complaints = await listComplaints({});
  let totalUpvotes = 0;
  let totalDownvotes = 0;
  let ratedCount = 0;
  let ratingSum = 0;

  for (const c of complaints) {
    totalUpvotes += c.upvotesCount || 0;
    totalDownvotes += c.downvotesCount || 0;
    if (c.rating && c.rating.score) {
      ratedCount++;
      ratingSum += c.rating.score;
    }
  }

  const averageComplaintRating = ratedCount > 0 ? Number((ratingSum / ratedCount).toFixed(1)) : 4.5;

  return {
    month: currentMonth,
    year: currentYear,
    totalResponses: allHostelFeedbacks.length,
    totalSubmissions: allHostelFeedbacks.length,
    categoryAverages,
    overallAverage,
    averageOverall: overallAverage,
    ratingDistribution: distribution,
    staffAverages,
    complaintMetrics: {
      averageRating: averageComplaintRating,
      totalRatings: ratedCount,
      totalUpvotes,
      totalDownvotes,
      totalComplaints: complaints.length,
    },
    recentComments,
  };
}
