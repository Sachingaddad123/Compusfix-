import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ImagePlus, Sparkles, Wand2, X } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_PRIORITIES,
  DEFAULT_DEPARTMENTS,
} from '../lib/constants.ts';
import type { AIAnalysisResult, ComplaintItem, UserProfile } from '../types.ts';

export function ComplaintForm({
  user,
  onSubmitted,
  onToast,
}: {
  user: UserProfile;
  onSubmitted: (complaint: ComplaintItem) => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({
    title: '',
    description: '',
    category: COMPLAINT_CATEGORIES[0] as string,
    department: user.department || DEFAULT_DEPARTMENTS[0].name,
    location: '',
    priority: 'Medium' as (typeof COMPLAINT_PRIORITIES)[number],
  });
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [imageOriginalName, setImageOriginalName] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<AIAnalysisResult | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [improving, setImproving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Only JPEG, PNG, and WebP images are allowed.');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setError('Image must be 4 MB or smaller.');
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageDataUrl(reader.result);
        setImageOriginalName(file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleImproveDescription = async () => {
    if (!form.description.trim()) {
      onToast('info', 'Enter a draft first', 'Write a brief description so AI can refine it.');
      return;
    }
    setImproving(true);
    try {
      const res = await apiFetch<{ improved: string }>('/api/ai/improve-description', {
        method: 'POST',
        body: JSON.stringify({
          title: form.title,
          category: form.category,
          location: form.location,
          draft: form.description,
        }),
      });
      setForm((p) => ({ ...p, description: res.improved }));
      onToast('success', 'Description refined', 'Review the updated text before submitting.');
    } catch (err) {
      onToast('error', 'AI assistant unavailable', err instanceof Error ? err.message : undefined);
    } finally {
      setImproving(false);
    }
  };

  const handleAnalyze = async () => {
    if (form.title.trim().length < 3 || form.description.trim().length < 8) {
      onToast('info', 'More detail needed', 'Enter a title and brief description first.');
      return;
    }
    setAiLoading(true);
    try {
      const res = await apiFetch<{ analysis: AIAnalysisResult }>('/api/ai/analyze-complaint', {
        method: 'POST',
        body: JSON.stringify({
          title: form.title,
          description: form.description,
          location: form.location,
          department: form.department,
        }),
      });
      setAiResult(res.analysis);
      onToast('info', 'AI recommendations ready', 'You can apply the suggested category or priority.');
    } catch (err) {
      onToast('error', 'AI analysis unavailable', err instanceof Error ? err.message : undefined);
    } finally {
      setAiLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ complaint: ComplaintItem; emailStatus?: string }>(
        '/api/complaints',
        {
          method: 'POST',
          body: JSON.stringify({
            ...form,
            imageDataUrl,
            imageOriginalName,
            aiCategory: aiResult?.suggestedCategory || null,
            aiPriority: aiResult?.recommendedPriority || null,
            aiDepartment: aiResult?.recommendedDepartment || null,
            aiSummary: aiResult?.summary || null,
            aiDuplicateRef: aiResult?.potentialDuplicateRef || null,
          }),
        },
      );
      onToast(
        'success',
        `Complaint submitted — ${res.complaint.referenceId}`,
        'Administrators have been notified for review.',
      );
      setForm({
        title: '',
        description: '',
        category: COMPLAINT_CATEGORIES[0],
        department: user.department || DEFAULT_DEPARTMENTS[0].name,
        location: '',
        priority: 'Medium',
      });
      setImageDataUrl(null);
      setImageOriginalName(null);
      setAiResult(null);
      if (fileRef.current) fileRef.current.value = '';
      onSubmitted(res.complaint);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit complaint.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
      <div className="pb-5 mb-6 border-b border-slate-100">
        <h2 className="text-xl font-bold text-[#101B35]">Submit a New Complaint</h2>
        <p className="text-xs text-slate-500 mt-1">
          Reporter: {user.fullName} · {user.memberId} · {user.role === 'staff' ? 'Staff' : 'Student'} · Reference ID generated automatically
        </p>
      </div>

      {error && (
        <div className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label htmlFor="cf-title" className="block text-xs font-semibold text-[#101B35] mb-1.5">
            Complaint Title
          </label>
          <input
            id="cf-title"
            type="text"
            required
            minLength={4}
            maxLength={160}
            value={form.title}
            onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
            placeholder="e.g., Projector not displaying in CS Lab 204"
            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none"
          />
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cf-category" className="block text-xs font-semibold text-[#101B35] mb-1.5">
              Category
            </label>
            <select
              id="cf-category"
              value={form.category}
              onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm bg-white focus:border-[#0099B8] focus:outline-none"
            >
              {COMPLAINT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="cf-priority" className="block text-xs font-semibold text-[#101B35] mb-1.5">
              Priority
            </label>
            <select
              id="cf-priority"
              value={form.priority}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  priority: e.target.value as (typeof COMPLAINT_PRIORITIES)[number],
                }))
              }
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm bg-white focus:border-[#0099B8] focus:outline-none"
            >
              {COMPLAINT_PRIORITIES.map((pri) => (
                <option key={pri} value={pri}>
                  {pri}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cf-department" className="block text-xs font-semibold text-[#101B35] mb-1.5">
              Department
            </label>
            <select
              id="cf-department"
              value={form.department}
              onChange={(e) => setForm((p) => ({ ...p, department: e.target.value }))}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm bg-white focus:border-[#0099B8] focus:outline-none"
            >
              {DEFAULT_DEPARTMENTS.map((d) => (
                <option key={d.code} value={d.name}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="cf-location" className="block text-xs font-semibold text-[#101B35] mb-1.5">
              Building / Location
            </label>
            <input
              id="cf-location"
              type="text"
              required
              minLength={2}
              maxLength={160}
              value={form.location}
              onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
              placeholder="e.g., Block B, 2nd Floor, Room 204"
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <label htmlFor="cf-desc" className="text-xs font-semibold text-[#101B35]">
              Complaint Description
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleImproveDescription}
                disabled={improving}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0099B8] hover:text-[#101B35] disabled:opacity-50"
              >
                <Wand2 className="w-3.5 h-3.5" />
                {improving ? 'Refining...' : 'Refine Writing'}
              </button>
              <span className="text-slate-300" aria-hidden="true">|</span>
              <button
                type="button"
                onClick={handleAnalyze}
                disabled={aiLoading}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#101B35] hover:text-[#0099B8] disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {aiLoading ? 'Analyzing...' : 'Suggest Category & Priority'}
              </button>
            </div>
          </div>
          <textarea
            id="cf-desc"
            rows={5}
            required
            minLength={10}
            maxLength={4000}
            value={form.description}
            onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            placeholder="Describe the issue clearly including when it started and how it affects classes or facilities."
            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none"
          />
        </div>

        {/* AI Recommendation box */}
        {aiResult && (
          <div className="p-4 rounded-lg bg-[#F4F7FB] border border-slate-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#101B35]">
                AI Triage Recommendations (Advisory Only)
              </p>
              <button
                type="button"
                onClick={() =>
                  setForm((p) => ({
                    ...p,
                    category: aiResult.suggestedCategory,
                    priority: aiResult.recommendedPriority,
                    department: DEFAULT_DEPARTMENTS.some((d) => d.name === aiResult.recommendedDepartment)
                      ? aiResult.recommendedDepartment
                      : p.department,
                  }))
                }
                className="text-xs font-semibold text-[#0099B8] hover:underline"
              >
                Apply Suggestions
              </button>
            </div>
            <div className="text-xs text-slate-600 flex flex-wrap gap-x-3 gap-y-1">
              <span>Category: {aiResult.suggestedCategory}</span>
              <span aria-hidden="true">·</span>
              <span>Priority: {aiResult.recommendedPriority}</span>
              <span aria-hidden="true">·</span>
              <span>Department: {aiResult.recommendedDepartment}</span>
            </div>
            <p className="text-xs text-slate-600">{aiResult.summary}</p>
            {aiResult.potentialDuplicateRef && (
              <p className="text-xs font-medium text-amber-800">
                Possible duplicate of {aiResult.potentialDuplicateRef}. Administration will review both records.
              </p>
            )}
          </div>
        )}

        {/* Image Upload */}
        <div>
          <label className="block text-xs font-semibold text-[#101B35] mb-1.5">
            Supporting Image (Optional · JPEG, PNG, or WebP · Max 4 MB)
          </label>
          {!imageDataUrl ? (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="w-full py-6 px-4 rounded-lg border border-dashed border-slate-300 bg-[#F4F7FB]/60 hover:bg-[#F4F7FB] transition-colors flex flex-col items-center justify-center gap-2 text-slate-600"
            >
              <ImagePlus className="w-6 h-6 text-[#0099B8]" />
              <span className="text-xs font-medium">Click to attach supporting photo evidence</span>
            </button>
          ) : (
            <div className="flex items-start gap-4 p-3 rounded-lg border border-slate-200 bg-[#F4F7FB]/60">
              <img
                src={imageDataUrl}
                alt="Complaint evidence preview"
                className="w-24 h-20 object-cover rounded-md border border-slate-200 shrink-0"
              />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-[#101B35] truncate">{imageOriginalName}</p>
                <p className="text-xs text-slate-500 mt-1">
                  Stored privately — visible only to you, assigned staff, and administrators.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setImageDataUrl(null);
                  setImageOriginalName(null);
                  if (fileRef.current) fileRef.current.value = '';
                }}
                aria-label="Remove image"
                className="p-1.5 text-slate-400 hover:text-red-600 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        <div className="pt-2 flex flex-wrap items-center justify-end gap-3">
          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-2.5 rounded-lg bg-[#101B35] text-white text-sm font-semibold hover:bg-[#17274A] disabled:opacity-60 transition-colors"
          >
            {submitting ? 'Submitting Complaint...' : 'Submit Complaint'}
          </button>
        </div>
      </form>
    </div>
  );
}
