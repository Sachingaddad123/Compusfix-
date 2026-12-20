import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Mail,
  MapPin,
  Menu,
  Phone,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { PublicStats } from '../types.ts';
import { apiFetch } from '../lib/api.ts';

const HERO_IMG = '/src/assets/images/hero_campus_courtyard_1797792872060.jpg';
const CLASSROOM_IMG = '/src/assets/images/feature_smart_classroom_1797792872678.jpg';
const LIBRARY_IMG = '/src/assets/images/feature_campus_library_1797792873966.jpg';
const ATRIUM_IMG = '/src/assets/images/feature_facilities_ops_1797792873949.jpg';

export function LandingPage({
  stats,
  onNavigateAuth,
}: {
  stats: PublicStats | null;
  onNavigateAuth: (mode: 'login' | 'register' | 'admin-login') => void;
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [contactForm, setContactForm] = useState({
    name: '',
    email: '',
    department: '',
    message: '',
  });
  const [contactSubmitting, setContactSubmitting] = useState(false);
  const [contactFeedback, setContactFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const handleContactSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setContactSubmitting(true);
    setContactFeedback(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/public/contact', {
        method: 'POST',
        body: JSON.stringify(contactForm),
      });
      setContactFeedback({ type: 'success', text: res.message });
      setContactForm({ name: '', email: '', department: '', message: '' });
    } catch (err) {
      setContactFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to send message.',
      });
    } finally {
      setContactSubmitting(false);
    }
  };

  return (
    <div id="home" className="min-h-screen bg-[#FFFFFF] text-[#101B35]">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#FFFFFF]/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <a
            href="#home"
            className="text-xl font-bold tracking-tight text-[#101B35] whitespace-nowrap shrink-0"
          >
            CampusFix
          </a>

          {/* Zone 2: 5 clean single-line navigation links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#home" className="hover:text-[#101B35] transition-colors whitespace-nowrap shrink-0">
              Home
            </a>
            <a href="#about" className="hover:text-[#101B35] transition-colors whitespace-nowrap shrink-0">
              About
            </a>
            <a href="#features" className="hover:text-[#101B35] transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-[#101B35] transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#contact" className="hover:text-[#101B35] transition-colors whitespace-nowrap shrink-0">
              Contact
            </a>
          </nav>

          {/* Zone 3: Single primary action button + mobile menu trigger */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateAuth('login')}
              className="hidden sm:inline-flex items-center justify-center px-5 py-2 rounded-lg bg-[#101B35] text-white text-sm font-semibold hover:bg-[#17274A] transition-colors whitespace-nowrap shrink-0"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-slate-200 text-[#101B35]"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile dropdown */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-2">
            {[
              { href: '#home', label: 'Home' },
              { href: '#about', label: 'About' },
              { href: '#features', label: 'Features' },
              { href: '#how-it-works', label: 'How It Works' },
              { href: '#contact', label: 'Contact' },
            ].map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className="block py-2.5 text-sm font-medium text-slate-700 hover:text-[#101B35]"
              >
                {item.label}
              </a>
            ))}
            <div className="pt-2 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigateAuth('register');
                }}
                className="w-full py-2.5 rounded-lg bg-[#101B35] text-white text-sm font-semibold"
              >
                Create Account
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigateAuth('login');
                }}
                className="w-full py-2.5 rounded-lg border border-slate-300 text-[#101B35] text-sm font-semibold"
              >
                Login
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Hero Section */}
      <section className="relative bg-[#101B35] text-white overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-medium text-[#00D9FF] mb-4">
                Smart College Complaint Management
              </p>
              <h1 className="text-[clamp(2.25rem,4.2vw,3.75rem)] font-bold leading-[1.08] tracking-tight text-balance">
                Your Campus. Your Voice. Better Facilities.
              </h1>
              <p className="mt-5 text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
                CampusFix makes college complaint management simple, transparent, and
                efficient. Report campus problems, track progress, and share feedback.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigateAuth('register')}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#00D9FF] text-[#101B35] text-sm font-bold hover:bg-[#3CE3FF] transition-colors whitespace-nowrap"
                >
                  Get Started
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateAuth('login')}
                  className="inline-flex items-center justify-center px-6 py-3 rounded-lg border border-white/25 text-white text-sm font-semibold hover:bg-white/10 transition-colors whitespace-nowrap"
                >
                  Log In
                </button>
              </div>
              <div className="mt-8 pt-6 border-t border-white/10 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-300">
                <span>Role-based dashboards</span>
                <span aria-hidden="true">·</span>
                <span>Live tracking timeline</span>
                <span aria-hidden="true">·</span>
                <span>AI-assisted triage</span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onNavigateAuth('admin-login')}
                  className="text-[#00D9FF] hover:underline font-medium"
                >
                  Admin Portal
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[280px] sm:min-h-[360px] lg:min-h-[420px] rounded-xl overflow-hidden border border-white/10 bg-[#17274A]">
                <img
                  src={HERO_IMG}
                  alt="Modern university campus courtyard illuminated at dusk"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B1328]/70 via-transparent to-transparent" />
                <div className="absolute bottom-5 left-5 right-5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-100">
                  <span>Unified facilities reporting across classrooms, labs, libraries, and hostels</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Full-width Live Database Statistics Row (Zero Fabricated Numbers) */}
      <section className="bg-[#F4F7FB] border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8">
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <p className="text-xs font-medium text-slate-500">Complaints Recorded</p>
              <p className="mt-2 text-3xl font-bold text-[#101B35] font-mono tabular-nums">
                {stats ? stats.totalComplaints : '—'}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <p className="text-xs font-medium text-slate-500">Confirmed Resolutions</p>
              <p className="mt-2 text-3xl font-bold text-[#101B35] font-mono tabular-nums">
                {stats ? stats.resolvedComplaints : '—'}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <p className="text-xs font-medium text-slate-500">Active Departments</p>
              <p className="mt-2 text-3xl font-bold text-[#101B35] font-mono tabular-nums">
                {stats ? stats.activeDepartments : '—'}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-5">
              <p className="text-xs font-medium text-slate-500">Registered Members</p>
              <p className="mt-2 text-3xl font-bold text-[#101B35] font-mono tabular-nums">
                {stats ? stats.registeredMembers : '—'}
              </p>
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Live totals fetched directly from the CampusFix PostgreSQL database.
          </p>
        </div>
      </section>

      {/* About Section */}
      <section id="about" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
        <div className="grid lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5">
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#101B35] text-balance">
              Built for accountable campus maintenance
            </h2>
          </div>
          <div className="lg:col-span-7 space-y-4 text-base text-slate-600 leading-relaxed">
            <p>
              Paper registers and scattered messages leave students and faculty guessing whether
              broken projectors, Wi-Fi outages, or hostel plumbing repairs are even being looked at.
              CampusFix replaces guesswork with a single structured record from submission to
              verified resolution.
            </p>
            <p>
              Every complaint receives a unique reference identifier, routes straight to authorized
              administrators with email alerts, supports photo evidence stored privately, and gives
              the original reporter a voice once repairs are confirmed complete.
            </p>
          </div>
        </div>
      </section>

      {/* Features Asymmetric Bento Grid */}
      <section id="features" className="bg-[#F4F7FB] border-y border-slate-200 py-16 lg:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-10">
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#101B35]">
              Core Capabilities
            </h2>
            <p className="mt-3 text-base text-slate-600">
              Dedicated workflows for Students, Staff, and Administrators on a single secure platform.
            </p>
          </div>

          <div className="grid lg:grid-cols-3 gap-6">
            {/* Wide marquee card */}
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
              <div className="aspect-[16/9] sm:aspect-[21/9] bg-[#101B35] overflow-hidden">
                <img
                  src={CLASSROOM_IMG}
                  alt="Modern college computer laboratory and classroom"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-6 flex-1 flex flex-col justify-between">
                <div>
                  <p className="text-xs text-slate-500">01 · Student & Staff Reporting</p>
                  <h3 className="mt-1.5 text-xl font-bold text-[#101B35]">
                    Structured submissions with evidence and AI triage assistance
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-2xl">
                    Submit classroom, lab, Wi-Fi, electricity, library, or hostel issues across 13
                    categories with priority levels and photo attachments. Optional Gemini AI helps
                    refine descriptions, recommend categories, and flag potential duplicates while
                    keeping final decisions with administrators.
                  </p>
                </div>
              </div>
            </div>

            {/* Side card */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
              <div className="aspect-[4/3] bg-[#101B35] overflow-hidden">
                <img
                  src={LIBRARY_IMG}
                  alt="Modern university library reading room"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-6 flex-1">
                <p className="text-xs text-slate-500">02 · Live Progress Tracking</p>
                <h3 className="mt-1.5 text-xl font-bold text-[#101B35]">
                  Every status transition recorded
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Track complaints across Submitted, Under Review, Assigned, In Progress, and
                  Resolved with timestamps, remarks, and instant in-app notifications.
                </p>
              </div>
            </div>

            {/* Bottom left */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
              <div>
                <ShieldCheck className="w-6 h-6 text-[#0099B8] mb-4" />
                <p className="text-xs text-slate-500">03 · Security & Access Control</p>
                <h3 className="mt-1.5 text-lg font-bold text-[#101B35]">
                  Role-isolated accounts and lockout defense
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Five consecutive failed sign-in attempts trigger an automatic 15-minute lockout.
                  Students only see their own records; Admins invite additional Admins through
                  verified single-use invitation links.
                </p>
              </div>
            </div>

            {/* Bottom wide */}
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden grid sm:grid-cols-5">
              <div className="sm:col-span-2 bg-[#101B35] min-h-[200px]">
                <img
                  src={ATRIUM_IMG}
                  alt="Clean university facilities atrium"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="sm:col-span-3 p-6 flex flex-col justify-center">
                <p className="text-xs text-slate-500">04 · Administration & Reports</p>
                <h3 className="mt-1.5 text-xl font-bold text-[#101B35]">
                  Assign staff, confirm resolutions, and export reports
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                  Admins assign tickets to active staff, review proposed resolutions before closing,
                  analyze department and category charts, inspect email delivery and audit logs, and
                  download date-filtered CSV reports.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
        <div className="max-w-2xl mb-12">
          <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#101B35]">
            How CampusFix Works
          </h2>
          <p className="mt-3 text-base text-slate-600">
            Four clear steps from reporting an issue to verifying its completion.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-8">
          {[
            {
              step: '01',
              title: 'Report Issue',
              icon: Building2,
              desc: 'Students or Staff submit location, category, priority, description, and optional photo evidence.',
            },
            {
              step: '02',
              title: 'Admin Alert & Triage',
              icon: Mail,
              desc: 'Administrators receive instant dashboard and email notifications with AI triage recommendations.',
            },
            {
              step: '03',
              title: 'Staff Assignment',
              icon: ClipboardCheck,
              desc: 'Assigned staff inspect the issue, log progress remarks, and submit resolution details for review.',
            },
            {
              step: '04',
              title: 'Confirm & Feedback',
              icon: CheckCircle2,
              desc: 'Admin confirms final resolution, notifies the reporter, and unlocks the 1–5 satisfaction survey.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.step} className="border-t border-slate-200 pt-6">
                <div className="flex items-center justify-between mb-4">
                  <span className="font-mono text-sm font-semibold text-[#0099B8] tabular-nums">
                    {item.step}
                  </span>
                  <Icon className="w-5 h-5 text-[#101B35]" />
                </div>
                <h3 className="text-lg font-bold text-[#101B35]">{item.title}</h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Contact Section */}
      <section id="contact" className="bg-[#F4F7FB] border-t border-slate-200 py-16 lg:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-12 gap-12 items-start">
            <div className="lg:col-span-5">
              <h2 className="text-3xl font-bold tracking-tight text-[#101B35]">
                Contact Campus Administration
              </h2>
              <p className="mt-3 text-base text-slate-600 leading-relaxed">
                Have a question about staff onboarding, department routing, or facility access? Send
                a message directly to the CampusFix operations office.
              </p>
              <div className="mt-8 space-y-4 text-sm text-slate-700">
                <div className="flex items-start gap-3">
                  <MapPin className="w-5 h-5 text-[#0099B8] shrink-0 mt-0.5" />
                  <span>Facilities & Student Services Office, Main Academic Block</span>
                </div>
                <div className="flex items-start gap-3">
                  <Mail className="w-5 h-5 text-[#0099B8] shrink-0 mt-0.5" />
                  <span>sachingaddada6@gmail.com</span>
                </div>
                <div className="flex items-start gap-3">
                  <Phone className="w-5 h-5 text-[#0099B8] shrink-0 mt-0.5" />
                  <span className="tabular-nums">Monday – Saturday · 9:00 AM – 5:30 PM</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
              <form onSubmit={handleContactSubmit} className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="contact-name" className="block text-xs font-semibold text-[#101B35] mb-1.5">
                      Full Name
                    </label>
                    <input
                      id="contact-name"
                      type="text"
                      required
                      value={contactForm.name}
                      onChange={(e) => setContactForm((p) => ({ ...p, name: e.target.value }))}
                      placeholder="Your full name"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="contact-email" className="block text-xs font-semibold text-[#101B35] mb-1.5">
                      College Email
                    </label>
                    <input
                      id="contact-email"
                      type="email"
                      required
                      value={contactForm.email}
                      onChange={(e) => setContactForm((p) => ({ ...p, email: e.target.value }))}
                      placeholder="name@college.edu"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="contact-dept" className="block text-xs font-semibold text-[#101B35] mb-1.5">
                    Department (Optional)
                  </label>
                  <input
                    id="contact-dept"
                    type="text"
                    value={contactForm.department}
                    onChange={(e) => setContactForm((p) => ({ ...p, department: e.target.value }))}
                    placeholder="e.g., Computer Science"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="contact-msg" className="block text-xs font-semibold text-[#101B35] mb-1.5">
                    Message
                  </label>
                  <textarea
                    id="contact-msg"
                    rows={4}
                    required
                    minLength={10}
                    value={contactForm.message}
                    onChange={(e) => setContactForm((p) => ({ ...p, message: e.target.value }))}
                    placeholder="Write your question or inquiry..."
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:border-[#0099B8] focus:outline-none resize-none"
                  />
                </div>

                {contactFeedback && (
                  <p
                    className={`text-sm font-medium ${
                      contactFeedback.type === 'success' ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {contactFeedback.text}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={contactSubmitting}
                  className="px-6 py-2.5 rounded-lg bg-[#101B35] text-white text-sm font-semibold hover:bg-[#17274A] disabled:opacity-60 transition-colors"
                >
                  {contactSubmitting ? 'Sending...' : 'Send Message'}
                </button>
              </form>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="bg-[#101B35] text-slate-300">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <p className="text-lg font-bold text-white tracking-tight">CampusFix</p>
            <p className="text-xs text-slate-400 mt-1">
              Smart College Complaint Management System · © {new Date().getFullYear()}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5 text-xs font-medium">
            <a href="#about" className="hover:text-white transition-colors">
              About
            </a>
            <a href="#features" className="hover:text-white transition-colors">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-white transition-colors">
              How It Works
            </a>
            <button
              type="button"
              onClick={() => onNavigateAuth('login')}
              className="hover:text-white transition-colors"
            >
              Student & Staff Login
            </button>
            <button
              type="button"
              onClick={() => onNavigateAuth('admin-login')}
              className="text-[#00D9FF] hover:underline"
            >
              Admin Login
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
