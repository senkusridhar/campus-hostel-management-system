import { NextRequest, NextResponse } from 'next/server';
import { verifyToken } from '@/lib/auth/jwt';
import {
  listRoomChangeRequests,
  submitRoomChangeRequest,
} from '@/lib/services/hostel-service';
import { handleApiError } from '@/lib/services/service-helpers';

export async function GET(req: NextRequest) {
  try {
    const sessionToken = req.cookies.get('hms_session')?.value;
    const session = sessionToken ? await verifyToken(sessionToken) : null;

    if (!session) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status') || undefined;
    const studentIdFilter =
      session.role === 'STUDENT'
        ? session.userId
        : searchParams.get('studentId') || undefined;

    const requests = await listRoomChangeRequests({
      studentId: studentIdFilter,
      status,
    });

    return NextResponse.json({ success: true, requests });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const sessionToken = req.cookies.get('hms_session')?.value;
    const session = sessionToken ? await verifyToken(sessionToken) : null;

    if (!session) {
      return NextResponse.json({ success: false, error: 'Authentication required.' }, { status: 401 });
    }

    // Role check: Students and Wardens/Admin can submit room change requests
    if (
      session.role !== 'STUDENT' &&
      session.role !== 'SUPER_ADMIN' &&
      session.role !== 'WARDEN'
    ) {
      return NextResponse.json({ success: false, error: 'Forbidden.' }, { status: 403 });
    }

    const body = await req.json();
    const { preferredRoomId, preferredBedId, requestType, reason, comment, studentId } = body;

    const effectiveStudentId =
      session.role === 'STUDENT' ? session.userId : studentId || session.userId;

    if (!preferredRoomId || !reason || typeof reason !== 'string' || !reason.trim()) {
      return NextResponse.json(
        { success: false, error: 'Preferred room ID and a valid reason are required.' },
        { status: 400 }
      );
    }

    const result = await submitRoomChangeRequest({
      studentId: effectiveStudentId,
      preferredRoomId,
      preferredBedId: typeof preferredBedId === 'string' && preferredBedId.trim() ? preferredBedId.trim() : undefined,
      requestType: requestType === 'BED_ALLOCATION' ? 'BED_ALLOCATION' : 'ROOM_CHANGE',
      reason: reason.trim(),
      comment: comment ? String(comment).trim() : undefined,
    });

    if (!result.success) {
      return NextResponse.json({ success: false, error: result.message }, { status: 400 });
    }

    return NextResponse.json(
      {
        success: true,
        message: result.message,
        request: result.request,
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

