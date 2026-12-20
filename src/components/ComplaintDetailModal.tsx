import { useEffect, useState, type FormEvent } from 'react';
import { Check, Star, X } from 'lucide-react';
import { apiFetch, getSessionToken } from '../lib/api.ts';
import {
  COMPLAINT_STATUSES,
  SATISFACTION_LEVELS,
  TRACKING_STAGES,
  formatDateTime,
} from '../lib/constants.ts';
import type {
  ComplaintHistoryItem,
  ComplaintItem,
  FeedbackItem,
  UserProfile,
} from '../types.ts';
import { PriorityLabel, StatusLabel } from './ui/StatusText.tsx';

function AuthorizedEvidenceImage({ filename, alt }: { filename: string; alt: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    const token = getSessionToken();
    fetch(`/api/uploads/${encodeURIComponent(filename)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((res) => {
        if (!res.ok) throw new Error('Image unavailable');
        return res.blob();
      })
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [filename]);

  if (failed) {
    return (
      <div className="p-4 rounded-lg bg-slate-100 text-xs text-slate-500">
        Evidence attachment could not be loaded.
      </div>
    );
  }
  if (!src) {
    return <div className="h-40 rounded-lg bg-slate-100 animate-pulse" />;
  }
  return (
    <img
      src={src}
      alt={alt}
      className="w-full max-h-80 object-contain rounded-lg border border-slate-200 bg-slate-50"
    />
  );
}

export function ComplaintDetailModal({
  complaintId,
  user,
  staffList,
  onClose,
  onUpdated,
  onToast,
}: {
  complaintId: number;
  user: UserProfile;
  staffList?: UserProfile[];
  onClose: () => void;
  onUpdated: () => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [complaint, setComplaint] = useState<ComplaintItem | null>(null);
  const [history, setHistory] = useState<ComplaintHistoryItem[]>([]);
  const [fb, setFb] = useState<FeedbackItem | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Admin controls
  const [adminStatus, setAdminStatus] = useState<string>('Under Review');
  const [assignedStaffId, setAssignedStaffId] = useState<string>('');
  const [adminRemarks, setAdminRemarks] = useState('');
  const [resolutionDetails, setResolutionDetails] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');

  // Staff controls
  const [staffStatus, setStaffStatus] = useState<'Assigned' | 'In Progress'>('In Progress');
  const [staffRemarks, setStaffRemarks] = useState('');
  const [proposedResolution, setProposedResolution] = useState('');
  const [notifyReporter, setNotifyReporter] = useState(true);

  // Feedback form
  const [rating, setRating] = useState(5);
  const [satisfactionLevel, setSatisfactionLevel] = useState<string>('Very Satisfied');
  const [comments, setComments] = useState('');

  const [saving, setSaving] = useState(false);

  const loadDetail = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        complaint: ComplaintItem;
        history: ComplaintHistoryItem[];
        feedback: FeedbackItem | null;
      }>(`/api/complaints/${complaintId}`);
      setComplaint(res.complaint);
      setHistory(res.history);
      setFb(res.feedback);
      setAdminStatus(res.complaint.status);
      setAssignedStaffId(res.complaint.assignedStaffId ? String(res.complaint.assignedStaffId) : '');
      setAdminRemarks(res.complaint.adminRemarks || '');
      setResolutionDetails(
        res.complaint.resolutionDetails || res.complaint.proposedResolution || '',
      );
      setRejectionReason(res.complaint.rejectionReason || '');
      setStaffStatus(res.complaint.status === 'Assigned' ? 'In Progress' : 'In Progress');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load complaint details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail();
  }, [complaintId]);

  const handleAdminSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!complaint) return;
    setSaving(true);
    try {
      await apiFetch(`/api/complaints/${complaint.id}/admin`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: adminStatus,
          assignedStaffId: assignedStaffId ? Number(assignedStaffId) : null,
          adminRemarks,
          resolutionDetails,
          rejectionReason,
        }),
      });
      onToast('success', 'Complaint updated', `Status saved as ${adminStatus}.`);
      await loadDetail();
      onUpdated();
    } catch (err) {
      onToast('error', 'Update failed', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleStaffSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!complaint) return;
    setSaving(true);
    try {
      await apiFetch(`/api/complaints/${complaint.id}/staff`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: staffStatus,
          progressRemarks: staffRemarks,
          proposedResolution: proposedResolution || null,
          notifyReporter,
        }),
      });
      onToast(
        'success',
        proposedResolution.trim() ? 'Resolution submitted for review' : 'Progress saved',
        'Administration has been notified.',
      );
      setStaffRemarks('');
      await loadDetail();
      onUpdated();
    } catch (err) {
      onToast('error', 'Progress update failed', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const handleFeedbackSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!complaint) return;
    setSaving(true);
    try {
      await apiFetch(`/api/complaints/${complaint.id}/feedback`, {
        method: 'POST',
        body: JSON.stringify({ rating, satisfactionLevel, comments }),
      });
      onToast('success', 'Feedback submitted', 'Thank you for rating the resolution.');
      await loadDetail();
      onUpdated();
    } catch (err) {
      onToast('error', 'Feedback failed', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  const currentStageIndex = complaint
    ? TRACKING_STAGES.indexOf(complaint.status as (typeof TRACKING_STAGES)[number])
    : -1;

  const isReporter = complaint && complaint.reporterId === user.id;
  const isAssignedStaff =
    complaint && user.role === 'staff' && complaint.assignedStaffId === user.id;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-[#0B1328]/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-white rounded-xl border border-slate-200 shadow-2xl max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 px-6 py-4 bg-white border-b border-slate-200">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-semibold text-[#101B35] tabular-nums">
                {complaint?.referenceId || 'Loading...'}
              </span>
              {complaint && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{complaint.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatDateTime(complaint.createdAt)}</span>
                </>
              )}
            </div>
            <h2 className="text-lg font-bold text-[#101B35] mt-1">
              {complaint?.title || 'Complaint Details'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#101B35] shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {loading ? (
            <div className="space-y-3 py-6">
              <div className="h-6 bg-slate-100 rounded w-1/3 animate-pulse" />
              <div className="h-20 bg-slate-100 rounded animate-pulse" />
              <div className="h-32 bg-slate-100 rounded animate-pulse" />
            </div>
          ) : error || !complaint ? (
            <p className="text-sm text-red-600">{error || 'Complaint not found.'}</p>
          ) : (
            <>
              {/* Visual Progress Timeline */}
              {complaint.status === 'Rejected' ? (
                <div className="p-4 rounded-lg bg-red-50 border border-red-200">
                  <p className="text-xs font-semibold text-red-800">Complaint Rejected</p>
                  <p className="text-sm text-red-700 mt-1">
                    {complaint.rejectionReason || 'No rejection explanation provided.'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto pb-2">
                  <div className="grid grid-cols-5 gap-2 min-w-[520px]">
                    {TRACKING_STAGES.map((stage, idx) => {
                      const done = currentStageIndex >= idx;
                      const current = currentStageIndex === idx;
                      return (
                        <div key={stage} className="flex flex-col items-start">
                          <div className="flex items-center w-full mb-2">
                            <div
                              className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 ${
                                done
                                  ? 'bg-[#101B35] text-[#00D9FF]'
                                  : 'bg-slate-200 text-slate-500'
                              }`}
                            >
                              {done ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                            </div>
                            {idx < TRACKING_STAGES.length - 1 && (
                              <div
                                className={`h-0.5 flex-1 mx-1 ${
                                  currentStageIndex > idx ? 'bg-[#101B35]' : 'bg-slate-200'
                                }`}
                              />
                            )}
                          </div>
                          <span
                            className={`text-xs font-medium whitespace-nowrap ${
                              current ? 'text-[#101B35] font-semibold' : done ? 'text-slate-700' : 'text-slate-400'
                            }`}
                          >
                            {stage}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Metadata row */}
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 py-4 border-y border-slate-100 text-xs">
                <div>
                  <span className="text-slate-500 block mb-1">Status & Priority</span>
                  <div className="flex items-center gap-2">
                    <StatusLabel status={complaint.status} />
                    <PriorityLabel priority={complaint.priority} />
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 block mb-1">Reporter</span>
                  <span className="font-semibold text-[#101B35]">{complaint.reporterName}</span>
                  <span className="text-slate-500 block">{complaint.reporterMemberId} · {complaint.reporterRole}</span>
                </div>
                <div>
                  <span className="text-slate-500 block mb-1">Department & Location</span>
                  <span className="font-semibold text-[#101B35]">{complaint.department}</span>
                  <span className="text-slate-500 block">{complaint.location}</span>
                </div>
                <div>
                  <span className="text-slate-500 block mb-1">Assigned Staff</span>
                  <span className="font-semibold text-[#101B35]">
                    {complaint.assignedStaffName || 'Unassigned'}
                  </span>
                  {complaint.resolvedAt && (
                    <span className="text-emerald-700 block">
                      Resolved {formatDateTime(complaint.resolvedAt)}
                    </span>
                  )}
                </div>
              </div>

              {/* Description & Remarks */}
              <div className="space-y-4">
                <div>
                  <h3 className="text-xs font-semibold text-slate-500 mb-1.5">Description</h3>
                  <p className="text-sm text-[#101B35] leading-relaxed whitespace-pre-wrap">
                    {complaint.description}
                  </p>
                </div>

                {complaint.aiSummary && user.role === 'admin' && (
                  <div className="p-3.5 rounded-lg bg-[#F4F7FB] border border-slate-200 text-xs text-slate-700 space-y-1">
                    <p className="font-semibold text-[#101B35]">AI Advisory Triage</p>
                    <p>
                      Suggested Category: {complaint.aiCategory || '—'} · Priority:{' '}
                      {complaint.aiPriority || '—'} · Department: {complaint.aiDepartment || '—'}
                    </p>
                    <p>{complaint.aiSummary}</p>
                    {complaint.aiDuplicateRef && (
                      <p className="text-amber-800 font-medium">
                        Potential duplicate of {complaint.aiDuplicateRef}
                      </p>
                    )}
                  </div>
                )}

                {complaint.adminRemarks && (
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                    <p className="font-semibold text-[#101B35] mb-1">Admin Remarks</p>
                    <p className="text-slate-700 leading-relaxed">{complaint.adminRemarks}</p>
                  </div>
                )}

                {complaint.staffProgressRemarks && (
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                    <p className="font-semibold text-[#101B35] mb-1">Staff Progress Remarks</p>
                    <p className="text-slate-700 leading-relaxed">{complaint.staffProgressRemarks}</p>
                  </div>
                )}

                {complaint.proposedResolution && complaint.status !== 'Resolved' && (
                  <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs">
                    <p className="font-semibold text-amber-900 mb-1">
                      Proposed Resolution (Awaiting Admin Confirmation)
                    </p>
                    <p className="text-amber-800 leading-relaxed">{complaint.proposedResolution}</p>
                  </div>
                )}

                {complaint.resolutionDetails && (
                  <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs">
                    <p className="font-semibold text-emerald-900 mb-1">Confirmed Resolution Details</p>
                    <p className="text-emerald-800 leading-relaxed">{complaint.resolutionDetails}</p>
                  </div>
                )}

                {complaint.imageFilename && (
                  <div>
                    <h3 className="text-xs font-semibold text-slate-500 mb-2">
                      Supporting Evidence ({complaint.imageOriginalName || 'Attachment'})
                    </h3>
                    <AuthorizedEvidenceImage
                      filename={complaint.imageFilename}
                      alt={`Evidence for ${complaint.referenceId}`}
                    />
                  </div>
                )}
              </div>

              {/* ADMIN MANAGEMENT PANEL */}
              {user.role === 'admin' && (
                <form
                  onSubmit={handleAdminSave}
                  className="p-5 rounded-xl bg-[#F4F7FB] border border-slate-200 space-y-4"
                >
                  <h3 className="text-sm font-bold text-[#101B35]">Administrative Action</h3>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#101B35] mb-1">
                        Update Status
                      </label>
                      <select
                        value={adminStatus}
                        onChange={(e) => setAdminStatus(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                      >
                        {COMPLAINT_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#101B35] mb-1">
                        Assign Staff Member
                      </label>
                      <select
                        value={assignedStaffId}
                        onChange={(e) => setAssignedStaffId(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                      >
                        <option value="">Unassigned</option>
                        {(staffList || []).map((st) => (
                          <option key={st.id} value={st.id}>
                            {st.fullName} — {st.department}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#101B35] mb-1">
                      Admin Remarks
                    </label>
                    <textarea
                      rows={2}
                      value={adminRemarks}
                      onChange={(e) => setAdminRemarks(e.target.value)}
                      placeholder="Add instructions or status context..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                    />
                  </div>
                  {adminStatus === 'Resolved' && (
                    <div>
                      <label className="block text-xs font-semibold text-[#101B35] mb-1">
                        Confirmed Resolution Details (Required)
                      </label>
                      <textarea
                        rows={2}
                        required
                        value={resolutionDetails}
                        onChange={(e) => setResolutionDetails(e.target.value)}
                        placeholder="Summarize the completed repair or action..."
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                  )}
                  {adminStatus === 'Rejected' && (
                    <div>
                      <label className="block text-xs font-semibold text-[#101B35] mb-1">
                        Rejection Explanation (Required)
                      </label>
                      <textarea
                        rows={2}
                        required
                        value={rejectionReason}
                        onChange={(e) => setRejectionReason(e.target.value)}
                        placeholder="Explain why this complaint was rejected..."
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                  )}
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-5 py-2 rounded-lg bg-[#101B35] text-white text-xs font-semibold hover:bg-[#17274A] disabled:opacity-60"
                    >
                      {saving ? 'Saving...' : 'Save Administrative Update'}
                    </button>
                  </div>
                </form>
              )}

              {/* STAFF ASSIGNED WORK PANEL */}
              {isAssignedStaff &&
                complaint.status !== 'Resolved' &&
                complaint.status !== 'Rejected' && (
                  <form
                    onSubmit={handleStaffSave}
                    className="p-5 rounded-xl bg-[#F4F7FB] border border-slate-200 space-y-4"
                  >
                    <h3 className="text-sm font-bold text-[#101B35]">
                      Update Assigned Work Progress
                    </h3>
                    <p className="text-xs text-slate-600">
                      Staff cannot approve final resolution independently. Submit proposed resolution
                      details for Administrator confirmation.
                    </p>
                    <div>
                      <label className="block text-xs font-semibold text-[#101B35] mb-1">
                        Work Status
                      </label>
                      <select
                        value={staffStatus}
                        onChange={(e) =>
                          setStaffStatus(e.target.value as 'Assigned' | 'In Progress')
                        }
                        className="w-full sm:w-64 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                      >
                        <option value="Assigned">Assigned</option>
                        <option value="In Progress">In Progress</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#101B35] mb-1">
                        Progress Remarks (Required)
                      </label>
                      <textarea
                        rows={2}
                        required
                        minLength={3}
                        value={staffRemarks}
                        onChange={(e) => setStaffRemarks(e.target.value)}
                        placeholder="Describe inspection findings or repair progress..."
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#101B35] mb-1">
                        Submit Resolution Details for Admin Review (Optional)
                      </label>
                      <textarea
                        rows={2}
                        value={proposedResolution}
                        onChange={(e) => setProposedResolution(e.target.value)}
                        placeholder="If work is finished, describe how the issue was fixed..."
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                      <input
                        type="checkbox"
                        checked={notifyReporter}
                        onChange={(e) => setNotifyReporter(e.target.checked)}
                        className="rounded border-slate-300"
                      />
                      Send progress update notification to the reporter
                    </label>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={saving}
                        className="px-5 py-2 rounded-lg bg-[#101B35] text-white text-xs font-semibold hover:bg-[#17274A] disabled:opacity-60"
                      >
                        {saving ? 'Submitting...' : 'Save Progress Update'}
                      </button>
                    </div>
                  </form>
                )}

              {/* FEEDBACK SECTION */}
              {fb ? (
                <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-200">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#101B35]">Resolution Feedback</h3>
                    <span className="text-xs font-mono font-semibold text-emerald-800">
                      {fb.rating}/5 · {fb.satisfactionLevel}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700 mt-2">{fb.comments}</p>
                  <p className="text-[11px] font-mono text-slate-500 mt-2">
                    Submitted {formatDateTime(fb.createdAt)}
                  </p>
                </div>
              ) : (
                isReporter &&
                complaint.status === 'Resolved' && (
                  <form
                    onSubmit={handleFeedbackSubmit}
                    className="p-5 rounded-xl bg-[#F4F7FB] border border-slate-200 space-y-4"
                  >
                    <h3 className="text-sm font-bold text-[#101B35]">
                      Share Your Resolution Feedback
                    </h3>
                    <div className="flex flex-wrap items-center gap-6">
                      <div>
                        <span className="block text-xs font-semibold text-[#101B35] mb-1.5">
                          Star Rating
                        </span>
                        <div className="flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              type="button"
                              onClick={() => setRating(star)}
                              aria-label={`Rate ${star} out of 5`}
                              className="p-1"
                            >
                              <Star
                                className={`w-6 h-6 ${
                                  star <= rating
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-slate-300'
                                }`}
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="flex-1 min-w-[200px]">
                        <label className="block text-xs font-semibold text-[#101B35] mb-1.5">
                          Satisfaction Level
                        </label>
                        <select
                          value={satisfactionLevel}
                          onChange={(e) => setSatisfactionLevel(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                        >
                          {SATISFACTION_LEVELS.map((lvl) => (
                            <option key={lvl} value={lvl}>
                              {lvl}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#101B35] mb-1.5">
                        Comments
                      </label>
                      <textarea
                        rows={3}
                        required
                        minLength={5}
                        value={comments}
                        onChange={(e) => setComments(e.target.value)}
                        placeholder="Share how well your issue was resolved..."
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={saving}
                        className="px-5 py-2 rounded-lg bg-[#101B35] text-white text-xs font-semibold hover:bg-[#17274A] disabled:opacity-60"
                      >
                        {saving ? 'Submitting...' : 'Submit Feedback'}
                      </button>
                    </div>
                  </form>
                )
              )}

              {/* History Audit Trail */}
              <div>
                <h3 className="text-sm font-bold text-[#101B35] mb-3">Status History</h3>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                  {history.map((h) => (
                    <div key={h.id} className="px-4 py-3 text-xs flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[#101B35]">
                          {h.previousStatus ? `${h.previousStatus} → ` : ''}
                          {h.newStatus}
                        </p>
                        <p className="text-slate-600 mt-0.5">
                          {h.remarks || 'Status updated.'}
                        </p>
                        <p className="text-slate-400 mt-1">
                          Updated by {h.updatedByName} ({h.updatedByRole})
                        </p>
                      </div>
                      <span className="font-mono text-slate-500 whitespace-nowrap tabular-nums">
                        {formatDateTime(h.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
