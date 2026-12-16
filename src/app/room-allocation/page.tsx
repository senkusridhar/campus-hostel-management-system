'use client';

import React, { useState, useEffect } from 'react';
import { PageHeader } from '@/components/ui/PageHeader';
import { StatCard } from '@/components/ui/StatCard';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Modal } from '@/components/ui/Modal';
import { FilterBar } from '@/components/ui/FilterBar';
import {
  RoomChangeRequestItem,
  RoomAllocationHistoryItem,
  Room,
  Hostel,
} from '@/types';
import {
  UserCheck,
  Clock,
  CheckCircle,
  AlertTriangle,
  UserPlus,
  ArrowRightLeft,
  History,
  Check,
  BedDouble,
  Ban,
} from 'lucide-react';

interface CurrentUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

export default function RoomAllocationPage() {
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const [activeTab, setActiveTab] = useState<'requests' | 'allocate' | 'history'>('requests');
  const [requests, setRequests] = useState<RoomChangeRequestItem[]>([]);
  const [history, setHistory] = useState<RoomAllocationHistoryItem[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [hostels, setHostels] = useState<Hostel[]>([]);
  const [studentRoomInfo, setStudentRoomInfo] = useState<{
    hasActiveAllocation: boolean;
    currentAllocation: RoomAllocationHistoryItem | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  // Review Modal State (Warden / Admin)
  const [reviewRequest, setReviewRequest] = useState<RoomChangeRequestItem | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'APPROVED' | 'REJECTED'>('APPROVED');
  const [wardenRemarks, setWardenRemarks] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  // Staff Direct Allocation Form
  const [allocForm, setAllocForm] = useState({
    studentId: 'STU2024099',
    roomId: '',
    reason: 'New regular academic year allotment',
  });

  // Student Bed Allocation Application Form
  const [studentAppForm, setStudentAppForm] = useState({
    preferredRoomId: '',
    preferredBedId: '',
    reason: 'Requesting bed allocation / room preference',
    comment: '',
  });

  // Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const isStudent = currentUser?.role === 'STUDENT';

  const showNotification = (text: string, isError = false) => {
    setActionMsg({ text, isError });
    setTimeout(() => setActionMsg(null), 5000);
  };

  const fetchData = async () => {
    try {
      const [meRes, rcRes, histRes, rRes, hRes] = await Promise.all([
        fetch('/api/auth/me'),
        fetch('/api/room-changes'),
        fetch('/api/allocations/history'),
        fetch('/api/rooms'),
        fetch('/api/hostels'),
      ]);

      let detectedRole = '';
      if (meRes.ok) {
        const meData = await meRes.json();
        if (meData.authenticated && meData.user) {
          setCurrentUser(meData.user);
          detectedRole = meData.user.role;
        }
      }

      if (detectedRole === 'STUDENT') {
        const srRes = await fetch('/api/student/room');
        if (srRes.ok) {
          const srData = await srRes.json();
          setStudentRoomInfo({
            hasActiveAllocation: Boolean(srData.hasActiveAllocation),
            currentAllocation: srData.currentAllocation || null,
          });
        }
      }

      if (rcRes.ok) {
        const rcData = await rcRes.json();
        if (rcData.requests) setRequests(rcData.requests);
      }
      if (histRes.ok) {
        const histData = await histRes.json();
        if (histData.history) setHistory(histData.history);
      }
      if (rRes.ok) {
        const rData = await rRes.json();
        if (rData.rooms) {
          setRooms(rData.rooms);
          const vacantOrPartial = rData.rooms.filter(
            (r: Room) => r.occupied < r.capacity && r.status !== 'MAINTENANCE'
          );
          if (!allocForm.roomId && vacantOrPartial[0]) {
            setAllocForm((prev) => ({ ...prev, roomId: vacantOrPartial[0].id }));
          }
          if (!studentAppForm.preferredRoomId && vacantOrPartial[0]) {
            setStudentAppForm((prev) => ({ ...prev, preferredRoomId: vacantOrPartial[0].id }));
          }
        }
      }
      if (hRes.ok) {
        const hData = await hRes.json();
        if (hData.hostels) setHostels(hData.hostels);
      }
    } catch (err) {
      console.warn('Failed to load allocation data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const currentAllocatedRoomId = studentRoomInfo?.currentAllocation?.roomId;
  const studentAvailableRooms = rooms.filter((r) => {
    const normStatus = String(r.status).toUpperCase().replace(/\s+/g, '_');
    if (normStatus === 'MAINTENANCE' || normStatus === 'BLOCKED') return false;
    if (r.occupied >= r.capacity) return false;
    if (currentAllocatedRoomId && r.id === currentAllocatedRoomId) return false;
    return true;
  });

  useEffect(() => {
    if (
      isStudent &&
      studentAvailableRooms.length > 0 &&
      !studentAvailableRooms.some((r) => r.id === studentAppForm.preferredRoomId)
    ) {
      setStudentAppForm((prev) => ({
        ...prev,
        preferredRoomId: studentAvailableRooms[0].id,
        preferredBedId: '',
      }));
    }
  }, [isStudent, rooms, currentAllocatedRoomId]);

  const selectedStudentTargetRoom = rooms.find((r) => r.id === studentAppForm.preferredRoomId);
  const availableBedsInTargetRoom =
    selectedStudentTargetRoom?.beds?.filter((b) => b.status === 'AVAILABLE') || [];

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewRequest) return;
    setActionLoading(true);
    try {
      const res = await fetch(`/api/room-changes/${reviewRequest.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision: reviewDecision,
          wardenRemarks,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setReviewRequest(null);
        setWardenRemarks('');
        showNotification(data.message || `Request ${reviewDecision.toLowerCase()} successfully.`);
        await fetchData();
      } else {
        showNotification(data.error || 'Failed to process decision.', true);
      }
    } catch {
      showNotification('Network error processing request.', true);
    } finally {
      setActionLoading(false);
    }
  };

  const handleCancelRequest = async (reqId: string) => {
    setActionLoading(true);
    try {
      const res = await fetch(`/api/room-changes/${reqId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision: 'CANCELLED',
          wardenRemarks: 'Cancelled by student',
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showNotification(data.message || 'Application cancelled.');
        await fetchData();
      } else {
        showNotification(data.error || 'Unable to cancel application.', true);
      }
    } catch {
      showNotification('Network error cancelling application.', true);
    } finally {
      setActionLoading(false);
    }
  };

  const handleDirectAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionLoading(true);
    try {
      const res = await fetch('/api/allocations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(allocForm),
      });
      const data = await res.json();
      if (res.ok) {
        showNotification(data.message || 'Resident allocated successfully.');
        await fetchData();
        setActiveTab('history');
      } else {
        showNotification(data.error || 'Allocation rejected.', true);
      }
    } catch {
      showNotification('Network error during allocation.', true);
    } finally {
      setActionLoading(false);
    }
  };

  const handleStudentApplicationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentAppForm.preferredRoomId) {
      showNotification('Please select an available room before submitting.', true);
      return;
    }
    setActionLoading(true);
    try {
      const requestType = studentRoomInfo?.hasActiveAllocation ? 'ROOM_CHANGE' : 'BED_ALLOCATION';
      const res = await fetch('/api/room-changes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          preferredRoomId: studentAppForm.preferredRoomId,
          preferredBedId: studentAppForm.preferredBedId || undefined,
          requestType,
          reason: studentAppForm.reason,
          comment: studentAppForm.comment || undefined,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        showNotification(
          data.message || 'Bed allocation application submitted for warden approval.'
        );
        setStudentAppForm((prev) => ({ ...prev, comment: '', preferredBedId: '' }));
        await fetchData();
        setActiveTab('requests');
      } else {
        showNotification(data.error || 'Could not submit application.', true);
      }
    } catch {
      showNotification('Network error while submitting application.', true);
    } finally {
      setActionLoading(false);
    }
  };

  const pendingRequestsCount = requests.filter((r) => r.status === 'PENDING').length;
  const approvedRequestsCount = requests.filter((r) => r.status === 'APPROVED').length;
  const activeAllocationsCount = history.filter((h) => h.status === 'ACTIVE').length;
  const vacantBedsCount = rooms.reduce(
    (sum, r) => sum + Math.max(0, r.capacity - r.occupied),
    0
  );

  const filteredRequests = requests.filter((req) => {
    if (statusFilter && req.status !== statusFilter) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      if (
        !req.studentName.toLowerCase().includes(q) &&
        !req.studentRegNo.toLowerCase().includes(q) &&
        !req.currentRoomNumber.toLowerCase().includes(q) &&
        !req.preferredRoomNumber.toLowerCase().includes(q)
      ) {
        return false;
      }
    }
    return true;
  });

  const filteredHistory = history.filter((h) => {
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      if (
        !h.studentName.toLowerCase().includes(q) &&
        !h.studentRegNo.toLowerCase().includes(q) &&
        !h.roomNumber.toLowerCase().includes(q) &&
        !h.hostelName.toLowerCase().includes(q)
      ) {
        return false;
      }
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <PageHeader
          title="Room Allocation & Transfer Management"
          subtitle={
            isStudent
              ? 'View your current bed allotment, apply for a bed or room transfer, and track request status'
              : 'Process new resident bed allotments, room change requests, and historical ledgers'
          }
        />
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('allocate')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-md text-xs font-semibold shadow-xs transition-colors"
          >
            <UserPlus className="w-4 h-4" />
            {isStudent ? 'Apply for Bed Allocation' : 'New Bed Allotment'}
          </button>
        </div>
      </div>

      {actionMsg && (
        <div
          className={`p-3 rounded-md text-xs flex items-center gap-2 border ${
            actionMsg.isError
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          {actionMsg.isError ? (
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          ) : (
            <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
          )}
          <span>{actionMsg.text}</span>
        </div>
      )}

      {/* Student Current Room Banner */}
      {isStudent && studentRoomInfo && (
        <div className="bg-white rounded-lg border border-slate-200 p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600">
              <BedDouble className="w-5 h-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                Your Current Allocation
              </p>
              {studentRoomInfo.hasActiveAllocation && studentRoomInfo.currentAllocation ? (
                <p className="text-sm font-bold text-slate-900">
                  {studentRoomInfo.currentAllocation.hostelName} • Room{' '}
                  {studentRoomInfo.currentAllocation.roomNumber} (Bed{' '}
                  {studentRoomInfo.currentAllocation.bedNumber})
                </p>
              ) : (
                <p className="text-sm font-bold text-amber-700">
                  No active bed allotted yet — click &ldquo;Apply for Bed Allocation&rdquo; to request one
                </p>
              )}
            </div>
          </div>
          {!pendingRequestsCount && (
            <button
              onClick={() => setActiveTab('allocate')}
              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded text-xs font-semibold transition-colors shrink-0"
            >
              {studentRoomInfo.hasActiveAllocation ? 'Request Room / Bed Change' : 'Apply Now'}
            </button>
          )}
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title={isStudent ? 'Pending Applications' : 'Pending Transfers'}
          value={String(pendingRequestsCount)}
          icon={Clock}
          badge={{ text: pendingRequestsCount > 0 ? 'In Review' : 'Clear', type: pendingRequestsCount > 0 ? 'warning' : 'neutral' }}
        />
        <StatCard
          title={isStudent ? 'My Active Beds' : 'Active Residents'}
          value={String(activeAllocationsCount)}
          icon={UserCheck}
          badge={{ text: activeAllocationsCount > 0 ? 'Allocated' : 'Unallocated', type: activeAllocationsCount > 0 ? 'positive' : 'warning' }}
        />
        <StatCard
          title="Vacant Beds"
          value={String(vacantBedsCount)}
          icon={CheckCircle}
          badge={{ text: 'Available', type: 'neutral' }}
        />
        <StatCard
          title="Approved Requests"
          value={String(approvedRequestsCount)}
          icon={ArrowRightLeft}
          badge={{ text: 'Processed', type: 'positive' }}
        />
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-slate-200 gap-6 text-xs font-bold overflow-x-auto">
        <button
          onClick={() => setActiveTab('requests')}
          className={`pb-3 flex items-center gap-2 transition-colors relative whitespace-nowrap ${
            activeTab === 'requests'
              ? 'text-slate-900 border-b-2 border-slate-900'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <ArrowRightLeft className="w-4 h-4" />
          <span>{isStudent ? 'My Bed Applications' : 'Room Change & Bed Applications'}</span>
          {pendingRequestsCount > 0 && (
            <span className="px-1.5 py-0.2 bg-amber-100 text-amber-800 rounded-full font-bold text-[10px]">
              {pendingRequestsCount}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab('allocate')}
          className={`pb-3 flex items-center gap-2 transition-colors relative whitespace-nowrap ${
            activeTab === 'allocate'
              ? 'text-slate-900 border-b-2 border-slate-900'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <UserPlus className="w-4 h-4" />
          <span>{isStudent ? 'Apply for Bed Allocation' : 'Direct Bed Allocation'}</span>
        </button>

        <button
          onClick={() => setActiveTab('history')}
          className={`pb-3 flex items-center gap-2 transition-colors relative whitespace-nowrap ${
            activeTab === 'history'
              ? 'text-slate-900 border-b-2 border-slate-900'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <History className="w-4 h-4" />
          <span>Allocation History Ledger</span>
        </button>
      </div>

      {/* TAB 1: Requests / Applications Queue */}
      {activeTab === 'requests' && (
        <div className="space-y-4">
          <FilterBar
            searchValue={searchQuery}
            onSearchChange={setSearchQuery}
            searchPlaceholder="Search student name, ID, or room number..."
            filters={[
              {
                key: 'status',
                placeholder: 'All Statuses',
                value: statusFilter,
                onChange: setStatusFilter,
                options: [
                  { label: 'Pending', value: 'PENDING' },
                  { label: 'Approved', value: 'APPROVED' },
                  { label: 'Rejected', value: 'REJECTED' },
                  { label: 'Cancelled', value: 'CANCELLED' },
                ],
              },
            ]}
          />

          <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                {isStudent ? 'My Bed Allocation & Transfer Requests' : 'Bed Allocation & Room Change Queue'}
              </h2>
              <span className="text-xs text-slate-500 font-medium">Sorted by latest submission</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-semibold">
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Student</th>
                    <th className="py-3 px-4">Current Allocation</th>
                    <th className="py-3 px-4">Requested Room / Bed</th>
                    <th className="py-3 px-4">Reason / Notes</th>
                    <th className="py-3 px-4">Submitted Date</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {filteredRequests.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-500 italic">
                        {loading
                          ? 'Loading allocation applications...'
                          : 'No bed allocation or room change requests found.'}
                      </td>
                    </tr>
                  ) : (
                    filteredRequests.map((req) => (
                      <tr key={req.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 font-semibold text-slate-700">
                          {req.requestType === 'BED_ALLOCATION' ? 'New Bed' : 'Room Change'}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-slate-900">{req.studentName}</p>
                          <p className="text-[10px] text-slate-400">
                            {req.studentRegNo} • {req.department}
                          </p>
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-600">
                          {req.requestType === 'BED_ALLOCATION'
                            ? 'Unallocated'
                            : `${req.currentHostelName} - Room ${req.currentRoomNumber} (${req.currentBedNumber})`}
                        </td>
                        <td className="py-3 px-4 font-bold text-indigo-700">
                          {req.preferredHostelName} - Room {req.preferredRoomNumber}
                          {req.preferredBedNumber && (
                            <span className="block text-[10px] font-mono text-indigo-500">
                              Preferred Bed: {req.preferredBedNumber}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-600 max-w-xs">
                          <p>{req.reason}</p>
                          {req.comment && (
                            <p className="text-[10px] text-slate-500 mt-0.5">{req.comment}</p>
                          )}
                          {req.wardenRemarks && (
                            <p className="text-[10px] text-slate-400 mt-0.5 italic">
                              Warden Note: {req.wardenRemarks}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-500">
                          {new Date(req.createdAt).toLocaleDateString()}
                        </td>
                        <td className="py-3 px-4">
                          <StatusBadge status={req.status} size="sm" />
                        </td>
                        <td className="py-3 px-4">
                          {req.status === 'PENDING' ? (
                            isStudent ? (
                              <button
                                onClick={() => handleCancelRequest(req.id)}
                                disabled={actionLoading}
                                className="px-2.5 py-1 border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded text-[11px] font-semibold flex items-center gap-1"
                              >
                                <Ban className="w-3 h-3" />
                                Cancel
                              </button>
                            ) : (
                              <button
                                onClick={() => {
                                  setReviewRequest(req);
                                  setReviewDecision('APPROVED');
                                  setWardenRemarks('Approved after verifying room capacity.');
                                }}
                                className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white rounded text-[11px] font-semibold flex items-center gap-1"
                              >
                                <Check className="w-3 h-3" />
                                Review
                              </button>
                            )
                          ) : (
                            <span className="text-[10px] text-slate-400 font-medium">Decided</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Student Bed Application OR Staff Direct Bed Allocation */}
      {activeTab === 'allocate' && (
        isStudent ? (
          <div className="bg-white rounded-lg border border-slate-200 p-6 shadow-sm max-w-2xl">
            <h2 className="text-base font-bold text-slate-900 mb-1">
              {studentRoomInfo?.hasActiveAllocation
                ? 'Apply for Bed Allocation / Room Change'
                : 'Apply for New Hostel Bed Allocation'}
            </h2>
            <p className="text-xs text-slate-500 mb-5">
              Select an available hostel room and optional preferred bed. Your application is queued for Warden review and automatically updates your allocation upon approval.
            </p>

            {studentAvailableRooms.length === 0 ? (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900">
                No vacant beds are currently available in eligible rooms. Please check back later or contact the Warden desk.
              </div>
            ) : (
              <form onSubmit={handleStudentApplicationSubmit} className="space-y-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Select Available Room
                  </label>
                  <select
                    required
                    value={studentAppForm.preferredRoomId}
                    onChange={(e) =>
                      setStudentAppForm({
                        ...studentAppForm,
                        preferredRoomId: e.target.value,
                        preferredBedId: '',
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-1 focus:ring-slate-900 bg-white"
                  >
                    {studentAvailableRooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        Room {r.roomNumber} ({r.roomType}) — {r.hostelName} • {r.block} [Available:{' '}
                        {r.capacity - r.occupied} / {r.capacity} beds]
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Preferred Bed <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <select
                    value={studentAppForm.preferredBedId}
                    onChange={(e) =>
                      setStudentAppForm({ ...studentAppForm, preferredBedId: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-1 focus:ring-slate-900 bg-white"
                  >
                    <option value="">Auto-assign any available bed in this room</option>
                    {availableBedsInTargetRoom.map((b) => (
                      <option key={b.id} value={b.id}>
                        Bed {b.bedNumber} (Available)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Application Reason <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={studentAppForm.reason}
                    onChange={(e) =>
                      setStudentAppForm({ ...studentAppForm, reason: e.target.value })
                    }
                    placeholder="e.g. Semester hostel accommodation / Quieter study wing / Medical convenience"
                    className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-1 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Additional Notes <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <textarea
                    rows={3}
                    value={studentAppForm.comment}
                    onChange={(e) =>
                      setStudentAppForm({ ...studentAppForm, comment: e.target.value })
                    }
                    placeholder="Any roommate preference, floor accessibility need, or supporting note..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-1 focus:ring-slate-900"
                  />
                </div>

                <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('requests')}
                    className="px-3 py-1.5 border border-slate-300 text-slate-700 rounded hover:bg-slate-100 font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={actionLoading}
                    className="px-4 py-1.5 bg-indigo-600 text-white rounded hover:bg-indigo-500 font-semibold disabled:opacity-50"
                  >
                    {actionLoading ? 'Submitting...' : 'Submit Bed Allocation Application'}
                  </button>
                </div>
              </form>
            )}
          </div>
        ) : (
          <div className="bg-white rounded-lg border border-slate-200 p-6 shadow-sm max-w-2xl">
            <h2 className="text-base font-bold text-slate-900 mb-1">New Resident Bed Allotment</h2>
            <p className="text-xs text-slate-500 mb-5">
              Assign an active student to an available room and bed. Validates gender match and room capacity.
            </p>

            <form onSubmit={handleDirectAllocation} className="space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Select Student</label>
                <select
                  required
                  value={allocForm.studentId}
                  onChange={(e) => setAllocForm({ ...allocForm, studentId: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-1 focus:ring-slate-900 bg-white"
                >
                  <option value="STU2024099">Karan Mehta (STU2024099 - CSE 1st Year - Male)</option>
                  <option value="STU2024018">Amit Verma (STU2024018 - ME 3rd Year - Male)</option>
                  <option value="STU2024012">Rahul Kumar (STU2024012 - CSE 3rd Year - Male)</option>
                  <option value="stu-demo-03">Vikas Sharma (STU2024033 - CE 2nd Year - Male)</option>
                  <option value="stu-demo-04">Priya Sharma (STU2024051 - ECE 3rd Year - Female)</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Target Room</label>
                <select
                  required
                  value={allocForm.roomId}
                  onChange={(e) => setAllocForm({ ...allocForm, roomId: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-1 focus:ring-slate-900 bg-white"
                >
                  {rooms
                    .filter((r) => r.occupied < r.capacity && r.status !== 'MAINTENANCE')
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        Room {r.roomNumber} ({r.roomType}) — {r.hostelName} • {r.block} [Available:{' '}
                        {r.capacity - r.occupied} / {r.capacity}]
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Allocation Reason / Notes</label>
                <input
                  type="text"
                  required
                  value={allocForm.reason}
                  onChange={(e) => setAllocForm({ ...allocForm, reason: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-1 focus:ring-slate-900"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('requests')}
                  className="px-3 py-1.5 border border-slate-300 text-slate-700 rounded hover:bg-slate-100 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="px-4 py-1.5 bg-slate-900 text-white rounded hover:bg-slate-800 font-semibold"
                >
                  {actionLoading ? 'Allocating...' : 'Submit Bed Allotment'}
                </button>
              </div>
            </form>
          </div>
        )
      )}

      {/* TAB 3: Allocation History Ledger */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          <FilterBar
            searchValue={searchQuery}
            onSearchChange={setSearchQuery}
            searchPlaceholder="Search student name, ID, or room in ledger..."
            filters={[]}
          />

          <div className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-sm">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Historical Allocation Ledger</h2>
              <span className="text-xs text-slate-500 font-medium">
                Showing {filteredHistory.length} ledger records
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-semibold">
                    <th className="py-3 px-4">Resident</th>
                    <th className="py-3 px-4">Hostel / Block</th>
                    <th className="py-3 px-4">Room & Bed</th>
                    <th className="py-3 px-4">Allotted Date</th>
                    <th className="py-3 px-4">Vacated Date</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Allotted By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {filteredHistory.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{item.studentName}</p>
                        <p className="text-[10px] text-slate-400">
                          {item.studentRegNo} • {item.department}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-slate-800">{item.hostelName}</p>
                        <p className="text-[10px] text-slate-400">{item.blockName}</p>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-bold text-slate-900">Room {item.roomNumber}</span>
                        <span className="block text-[10px] font-mono text-slate-500 font-medium">
                          {item.bedNumber}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {new Date(item.allocatedAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 px-4 text-slate-500">
                        {item.vacatedAt ? new Date(item.vacatedAt).toLocaleDateString() : '—'}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={item.status} size="sm" />
                      </td>
                      <td className="py-3 px-4 text-slate-500">{item.allocatedByName || 'Administrator'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Review Request Modal (Warden / Super Admin) */}
      <Modal
        isOpen={!!reviewRequest}
        onClose={() => setReviewRequest(null)}
        title={`Review Request - ${reviewRequest?.id || ''}`}
        subtitle={`Student: ${reviewRequest?.studentName || ''} (${reviewRequest?.studentRegNo || ''})`}
      >
        {reviewRequest && (
          <form onSubmit={handleReviewSubmit} className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 rounded-lg border border-slate-200">
              <div>
                <span className="text-[10px] text-slate-400 font-semibold block uppercase">
                  Current Room
                </span>
                <span className="font-bold text-slate-800">
                  {reviewRequest.requestType === 'BED_ALLOCATION'
                    ? 'Unallocated (New Applicant)'
                    : `Room ${reviewRequest.currentRoomNumber} (${reviewRequest.currentHostelName})`}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 font-semibold block uppercase">
                  Requested Room
                </span>
                <span className="font-bold text-indigo-700">
                  Room {reviewRequest.preferredRoomNumber} ({reviewRequest.preferredHostelName})
                  {reviewRequest.preferredBedNumber ? ` • Bed ${reviewRequest.preferredBedNumber}` : ''}
                </span>
              </div>
            </div>

            <div>
              <span className="text-slate-500 font-semibold block mb-1">Student Reason:</span>
              <p className="p-2.5 bg-slate-50 rounded border border-slate-100 text-slate-700">
                {reviewRequest.reason}
              </p>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Decision</label>
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="decision"
                    value="APPROVED"
                    checked={reviewDecision === 'APPROVED'}
                    onChange={() => setReviewDecision('APPROVED')}
                    className="text-slate-900"
                  />
                  <span className="font-bold text-emerald-700">Approve Allotment</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="decision"
                    value="REJECTED"
                    checked={reviewDecision === 'REJECTED'}
                    onChange={() => setReviewDecision('REJECTED')}
                    className="text-slate-900"
                  />
                  <span className="font-bold text-rose-700">Reject Request</span>
                </label>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Warden Decision Remarks</label>
              <textarea
                rows={3}
                required
                value={wardenRemarks}
                onChange={(e) => setWardenRemarks(e.target.value)}
                placeholder="Enter remarks or grounds for decision..."
                className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-1 focus:ring-slate-900"
              />
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReviewRequest(null)}
                className="px-3 py-1.5 border border-slate-300 text-slate-700 rounded hover:bg-slate-100 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionLoading}
                className="px-4 py-1.5 bg-slate-900 text-white rounded hover:bg-slate-800 font-semibold"
              >
                {actionLoading ? 'Submitting...' : 'Confirm Decision'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
