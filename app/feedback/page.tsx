'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  Star,
} from 'lucide-react';
import {
  feedbackService,
  PublicLinkError,
  SolutionChoice,
} from '@/services/feedback';
import {
  AREA_RATING_ITEMS,
  FEATURE_OPTIONS,
  INDUSTRY_OPTIONS,
  PAIN_POINT_OPTIONS,
  SOLUTION_CHOICE_OPTIONS,
  SOLUTION_GROUPS,
  TENURE_OPTIONS,
} from '@/lib/feedbackFormConfig';

function SectionHeader({
  num,
  title,
  subtitle,
}: {
  num: number;
  title: string;
  subtitle?: string;
}) {
  return (
    <div className="mb-5">
      <h2 className="text-lg font-bold text-slate-900 flex items-baseline gap-2.5">
        <span className="text-[#e54834] font-extrabold">{num}</span>
        <span>{title}</span>
      </h2>
      {subtitle && (
        <p className="text-xs sm:text-sm text-slate-500 mt-1">{subtitle}</p>
      )}
    </div>
  );
}

const inputCls =
  'w-full rounded-lg bg-white border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#e54834] focus:ring-2 focus:ring-[#e54834]/15 transition-colors';

function FeedbackFormInner() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';

  const [checking, setChecking] = useState(true);
  const [linkProblem, setLinkProblem] = useState<{ code: string; message: string } | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);

  // Section 1
  const [name, setName] = useState('');
  const [designation, setDesignation] = useState('');
  const [company, setCompany] = useState('');
  const [industry, setIndustry] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [tenure, setTenure] = useState('');

  // Section 2
  const [painPoints, setPainPoints] = useState<string[]>([]);
  const [biggestPainPoint, setBiggestPainPoint] = useState('');

  // Section 3
  const [overallRating, setOverallRating] = useState<number | null>(null);
  const [hoverStar, setHoverStar] = useState<number | null>(null);
  const [areaRatings, setAreaRatings] = useState<Record<string, number>>({});
  const [likedMost, setLikedMost] = useState('');
  const [improveFirst, setImproveFirst] = useState('');

  // Section 4
  const [desiredFeatures, setDesiredFeatures] = useState<string[]>([]);
  const [otherFeatureRequest, setOtherFeatureRequest] = useState('');

  // Section 5
  const [npsScore, setNpsScore] = useState<number | null>(null);
  const [npsReason, setNpsReason] = useState('');
  const [referralName, setReferralName] = useState('');
  const [referralInfo, setReferralInfo] = useState('');

  // Section 6
  const [testimonial, setTestimonial] = useState('');
  const [testimonialConsent, setTestimonialConsent] = useState(false);

  // Section 7
  const [solutionsFeedback, setSolutionsFeedback] = useState<Record<string, SolutionChoice>>({});
  const [otherSolutionRequest, setOtherSolutionRequest] = useState('');
  const [arrangeDemo, setArrangeDemo] = useState(false);

  useEffect(() => {
    if (!token) {
      setLinkProblem({
        code: 'invalid',
        message: 'No feedback token was provided in this link.',
      });
      setChecking(false);
      return;
    }

    let cancelled = false;
    setChecking(true);
    feedbackService
      .getPublicLink(token)
      .then((info) => {
        if (cancelled) return;
        if (info.client_name) setName(info.client_name);
        if (info.client_email) setEmail(info.client_email);
        setExpiresAt(info.expires_at);
        setLinkProblem(null);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof PublicLinkError) {
          setLinkProblem({ code: err.code, message: err.message });
        } else {
          setLinkProblem({
            code: 'error',
            message: 'Unable to validate this feedback link right now.',
          });
        }
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  const progressPct = useMemo(() => {
    const checks = [
      name.trim().length > 0,
      company.trim().length > 0,
      email.trim().length > 0,
      painPoints.length > 0 || biggestPainPoint.trim().length > 0,
      overallRating !== null,
      Object.keys(areaRatings).length > 0,
      desiredFeatures.length > 0 || otherFeatureRequest.trim().length > 0,
      npsScore !== null,
      testimonial.trim().length > 0 || npsReason.trim().length > 0,
      Object.keys(solutionsFeedback).length > 0,
    ];
    const done = checks.filter(Boolean).length;
    return Math.round((done / checks.length) * 100);
  }, [
    name,
    company,
    email,
    painPoints,
    biggestPainPoint,
    overallRating,
    areaRatings,
    desiredFeatures,
    otherFeatureRequest,
    npsScore,
    testimonial,
    npsReason,
    solutionsFeedback,
  ]);

  const toggleItem = (
    list: string[],
    setList: React.Dispatch<React.SetStateAction<string[]>>,
    item: string
  ) => {
    setList((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!name.trim() || !company.trim() || !email.trim()) {
      setFormError('Please fill in your name, company, and email in Section 1.');
      return;
    }
    if (!email.includes('@') || !email.split('@')[1]?.includes('.')) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (overallRating === null) {
      setFormError('Please rate Nurofin overall in Section 3.');
      return;
    }
    if (npsScore === null) {
      setFormError('Please select a recommendation score (0–10) in Section 5.');
      return;
    }

    setSubmitting(true);
    try {
      await feedbackService.submitPublicFeedback(token, {
        name: name.trim(),
        designation: designation.trim() || undefined,
        company: company.trim(),
        industry: industry || undefined,
        email: email.trim(),
        phone: phone.trim() || undefined,
        tenure: tenure || undefined,
        pain_points: painPoints,
        biggest_pain_point: biggestPainPoint.trim() || undefined,
        overall_rating: overallRating,
        area_ratings: areaRatings,
        liked_most: likedMost.trim() || undefined,
        improve_first: improveFirst.trim() || undefined,
        desired_features: desiredFeatures,
        other_feature_request: otherFeatureRequest.trim() || undefined,
        nps_score: npsScore,
        nps_reason: npsReason.trim() || undefined,
        referral_contact_name: referralName.trim() || undefined,
        referral_contact_info: referralInfo.trim() || undefined,
        testimonial: testimonial.trim() || undefined,
        testimonial_consent: testimonialConsent,
        solutions_feedback: solutionsFeedback,
        other_solution_request: otherSolutionRequest.trim() || undefined,
        arrange_demo: arrangeDemo,
      });
      setSubmitted(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      if (err instanceof PublicLinkError) {
        setLinkProblem({ code: err.code, message: err.message });
      } else {
        setFormError(err?.message || 'Failed to submit feedback. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen bg-white text-slate-900 normal-case flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <Loader2 className="w-7 h-7 animate-spin text-[#e54834]" />
          <p className="text-sm text-slate-500">Verifying your private feedback link…</p>
        </div>
      </div>
    );
  }

  if (linkProblem) {
    const isExpired = linkProblem.code === 'expired';
    const isUsed = linkProblem.code === 'used';
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 normal-case flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl bg-white border border-slate-200 p-8 text-center shadow-lg">
          <div className="w-12 h-12 rounded-full bg-red-50 border border-red-200 flex items-center justify-center mx-auto mb-4">
            {isUsed ? (
              <Lock className="w-6 h-6 text-[#e54834]" />
            ) : (
              <Clock className="w-6 h-6 text-[#e54834]" />
            )}
          </div>
          <p className="text-xs font-semibold tracking-wide text-[#e54834] uppercase mb-2">
            Nurofin · GMDI
          </p>
          <h1 className="text-2xl font-bold text-slate-900 mb-2">
            {isExpired
              ? 'This link has expired'
              : isUsed
                ? 'Feedback already submitted'
                : 'Feedback link unavailable'}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            {isExpired
              ? 'Private feedback links are valid for 48 hours and this link has passed its expiry time. Please contact your Nurofin representative for a fresh link.'
              : isUsed
                ? 'This private feedback link has already been used and cannot be submitted again. Thank you for your response!'
                : linkProblem.message}
          </p>
        </div>
      </div>
    );
  }

  if (submitted) {
    return (
      <div className="min-h-screen bg-slate-50 text-slate-900 normal-case flex items-center justify-center p-6">
        <div className="max-w-lg w-full rounded-2xl bg-white border border-slate-200 p-8 sm:p-10 text-center shadow-lg">
          <div className="w-14 h-14 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center mx-auto mb-5">
            <CheckCircle2 className="w-7 h-7 text-emerald-600" />
          </div>
          <p className="text-xs font-semibold tracking-wide text-[#e54834] uppercase mb-2">
            Nurofin · GMDI
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 mb-3">
            Thank you for sharing your feedback
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed mb-6">
            Your responses have been recorded. Our product and leadership team will review what matters most to{' '}
            <span className="text-slate-900 font-semibold">{company}</span>. This private link is now closed.
          </p>
          {arrangeDemo && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-xs text-slate-700">
              We noted your request for a demo of the solutions you marked as{' '}
              <span className="text-[#e54834] font-semibold">Interested</span> — our team will follow up at{' '}
              <span className="text-slate-900 font-medium">{email}</span>.
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 normal-case py-10 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <span className="text-xs font-bold tracking-wide text-[#e54834]">
              Nurofin · GMDI
            </span>
            {expiresAt && (
              <span className="text-[11px] text-slate-500 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#e54834]" />
                Private 48-hour link · Expires{' '}
                {new Date(expiresAt).toLocaleString(undefined, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </span>
            )}
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 leading-tight">
            Help us build what your business needs next
          </h1>
          <p className="text-sm text-slate-600 mt-3 leading-relaxed">
            Five minutes of your time tells us where payments hurt, what to build, and how we&apos;re doing. Fields marked{' '}
            <span className="text-[#e54834] font-semibold">*</span> are required.
          </p>

          {/* Progress Bar */}
          <div className="mt-6">
            <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
              <div
                className="h-full bg-[#e54834] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <p className="text-xs text-slate-500 mt-2">{progressPct}% complete</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* 1 About you */}
          <section className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-7 shadow-sm">
            <SectionHeader
              num={1}
              title="About you"
              subtitle="So we know who to thank and follow up with."
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Your name <span className="text-[#e54834]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Designation
                </label>
                <input
                  type="text"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Company <span className="text-[#e54834]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Industry
                </label>
                <select
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  className={inputCls}
                >
                  <option value="">Select…</option>
                  {INDUSTRY_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Email <span className="text-[#e54834]">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Phone / WhatsApp
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  How long have you been with us?
                </label>
                <select
                  value={tenure}
                  onChange={(e) => setTenure(e.target.value)}
                  className={inputCls}
                >
                  <option value="">Select…</option>
                  {TENURE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* 2 Your pain points */}
          <section className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-7 shadow-sm">
            <SectionHeader
              num={2}
              title="Your pain points"
              subtitle="What makes payments hard in your business today — with us or anywhere else?"
            />

            <div className="flex flex-wrap gap-2.5 mb-5">
              {PAIN_POINT_OPTIONS.map((item) => {
                const selected = painPoints.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleItem(painPoints, setPainPoints, item)}
                    className={`inline-flex items-center gap-2.5 rounded-full px-3.5 py-2 text-xs sm:text-sm border transition-all cursor-pointer ${
                      selected
                        ? 'bg-red-50 border-[#e54834] text-slate-900 font-medium'
                        : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center border ${
                        selected
                          ? 'bg-[#e54834] border-[#e54834] text-white'
                          : 'border-slate-400 bg-white'
                      }`}
                    >
                      {selected && <Check className="w-3 h-3 stroke-[3]" />}
                    </span>
                    <span>{item}</span>
                  </button>
                );
              })}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Tell us about the biggest one
              </label>
              <textarea
                rows={3}
                value={biggestPainPoint}
                onChange={(e) => setBiggestPainPoint(e.target.value)}
                placeholder="e.g. Settlements reach us a day late, so our finance team reconciles by hand every morning."
                className={inputCls}
              />
            </div>
          </section>

          {/* 3 How are we doing? */}
          <section className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-7 shadow-sm">
            <SectionHeader num={3} title="How are we doing?" />

            <div className="mb-6">
              <label className="block text-xs font-medium text-slate-700 mb-2.5">
                Overall, how would you rate Nurofin? <span className="text-[#e54834]">*</span>
              </label>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((star) => {
                  const active = (hoverStar ?? overallRating ?? 0) >= star;
                  return (
                    <button
                      key={star}
                      type="button"
                      onMouseEnter={() => setHoverStar(star)}
                      onMouseLeave={() => setHoverStar(null)}
                      onClick={() => setOverallRating(star)}
                      className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                      aria-label={`Rate ${star} out of 5`}
                    >
                      <Star
                        className={`w-7 h-7 transition-colors ${
                          active
                            ? 'fill-[#e54834] text-[#e54834]'
                            : 'text-slate-300'
                        }`}
                      />
                    </button>
                  );
                })}
                {overallRating !== null && (
                  <span className="ml-2 text-xs text-slate-500 font-medium">
                    {overallRating} / 5
                  </span>
                )}
              </div>
            </div>

            <div className="mb-6">
              <p className="text-xs font-medium text-slate-500 mb-3">
                Rate each area from 1 (poor) to 5 (excellent).
              </p>
              <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-slate-50/50">
                {AREA_RATING_ITEMS.map((area) => {
                  const current = areaRatings[area.key];
                  return (
                    <div
                      key={area.key}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-3"
                    >
                      <span className="text-xs sm:text-sm text-slate-800 font-medium">
                        {area.label}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {[1, 2, 3, 4, 5].map((num) => (
                          <button
                            key={num}
                            type="button"
                            onClick={() =>
                              setAreaRatings((prev) => ({
                                ...prev,
                                [area.key]: num,
                              }))
                            }
                            className={`w-8 h-8 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                              current === num
                                ? 'bg-[#e54834] border-[#e54834] text-white'
                                : 'bg-white border-slate-300 text-slate-600 hover:border-slate-400 hover:text-slate-900'
                            }`}
                          >
                            {num}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  What do you like most about working with us?
                </label>
                <textarea
                  rows={3}
                  value={likedMost}
                  onChange={(e) => setLikedMost(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  What should we improve first?
                </label>
                <textarea
                  rows={3}
                  value={improveFirst}
                  onChange={(e) => setImproveFirst(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>
          </section>

          {/* 4 Features you'd like */}
          <section className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-7 shadow-sm">
            <SectionHeader
              num={4}
              title="Features you'd like"
              subtitle="Pick everything that would make a real difference."
            />

            <div className="flex flex-wrap gap-2.5 mb-5">
              {FEATURE_OPTIONS.map((item) => {
                const selected = desiredFeatures.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() =>
                      toggleItem(desiredFeatures, setDesiredFeatures, item)
                    }
                    className={`inline-flex items-center gap-2.5 rounded-full px-3.5 py-2 text-xs sm:text-sm border transition-all cursor-pointer ${
                      selected
                        ? 'bg-red-50 border-[#e54834] text-slate-900 font-medium'
                        : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center border ${
                        selected
                          ? 'bg-[#e54834] border-[#e54834] text-white'
                          : 'border-slate-400 bg-white'
                      }`}
                    >
                      {selected && <Check className="w-3 h-3 stroke-[3]" />}
                    </span>
                    <span>{item}</span>
                  </button>
                );
              })}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Anything else you wish we offered?
              </label>
              <textarea
                rows={2}
                value={otherFeatureRequest}
                onChange={(e) => setOtherFeatureRequest(e.target.value)}
                className={inputCls}
              />
            </div>
          </section>

          {/* 5 Would you recommend us? */}
          <section className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-7 shadow-sm">
            <SectionHeader num={5} title="Would you recommend us?" />

            <div className="mb-5">
              <label className="block text-xs font-medium text-slate-700 mb-3">
                How likely are you to recommend Nurofin to a friend or another business?{' '}
                <span className="text-[#e54834]">*</span>
              </label>
              <div className="grid grid-cols-6 sm:grid-cols-11 gap-1.5">
                {Array.from({ length: 11 }, (_, idx) => idx).map((score) => (
                  <button
                    key={score}
                    type="button"
                    onClick={() => setNpsScore(score)}
                    className={`h-10 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      npsScore === score
                        ? 'bg-[#e54834] border-[#e54834] text-white'
                        : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400'
                    }`}
                  >
                    {score}
                  </button>
                ))}
              </div>
              <div className="flex justify-between text-[11px] text-slate-500 mt-1.5">
                <span>Not likely</span>
                <span>Very likely</span>
              </div>
            </div>

            <div className="mb-5">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                What&apos;s the main reason for your score?
              </label>
              <textarea
                rows={2}
                value={npsReason}
                onChange={(e) => setNpsReason(e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                Do you know a business that could use Nurofin?
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="Contact name & company"
                  value={referralName}
                  onChange={(e) => setReferralName(e.target.value)}
                  className={inputCls}
                />
                <input
                  type="text"
                  placeholder="Email or phone"
                  value={referralInfo}
                  onChange={(e) => setReferralInfo(e.target.value)}
                  className={inputCls}
                />
              </div>
            </div>
          </section>

          {/* 6 A few words for our website */}
          <section className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-7 shadow-sm">
            <SectionHeader
              num={6}
              title="A few words for our website"
              subtitle="If you're happy with us, a short testimonial helps other businesses trust us. Write it in your own words."
            />

            <div className="mb-4">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Your testimonial
              </label>
              <textarea
                rows={3}
                value={testimonial}
                onChange={(e) => setTestimonial(e.target.value)}
                placeholder="One to three sentences about your experience with Nurofin."
                className={inputCls}
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={testimonialConsent}
                onChange={(e) => setTestimonialConsent(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 bg-white accent-[#e54834]"
              />
              <span>
                By sharing a testimonial, you agree that Nurofin may publish it on our website and marketing materials with your name, designation and company.
              </span>
            </label>
          </section>

          {/* 7 Our solutions */}
          <section className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-7 shadow-sm">
            <SectionHeader
              num={7}
              title="Our solutions"
              subtitle="Here's everything Nurofin offers. For each one, tell us if you already use it, would like to try it, or don't need it."
            />

            <div className="space-y-6">
              {SOLUTION_GROUPS.map((group) => (
                <div key={group.title}>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#e54834] mb-3">
                    {group.title}
                  </h3>
                  <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-slate-50/40">
                    {group.items.map((sol) => {
                      const chosen = solutionsFeedback[sol.key];
                      return (
                        <div
                          key={sol.key}
                          className="flex flex-col md:flex-row md:items-center justify-between gap-3 px-4 py-3.5"
                        >
                          <div>
                            <div className="text-sm font-semibold text-slate-900">
                              {sol.name}
                            </div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              {sol.description}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            {SOLUTION_CHOICE_OPTIONS.map((opt) => (
                              <button
                                key={opt.value}
                                type="button"
                                onClick={() =>
                                  setSolutionsFeedback((prev) => ({
                                    ...prev,
                                    [sol.key]: opt.value,
                                  }))
                                }
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                                  chosen === opt.value
                                    ? 'bg-[#e54834] border-[#e54834] text-white'
                                    : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Is there any other solution you&apos;d like from us?
              </label>
              <textarea
                rows={2}
                value={otherSolutionRequest}
                onChange={(e) => setOtherSolutionRequest(e.target.value)}
                placeholder="e.g. Cross-border collections, merchant onboarding & KYC APIs, GST invoice reconciliation…"
                className={inputCls}
              />
            </div>

            <label className="flex items-center gap-2.5 text-xs sm:text-sm text-slate-800 mt-4 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={arrangeDemo}
                onChange={(e) => setArrangeDemo(e.target.checked)}
                className="rounded border-slate-300 bg-white accent-[#e54834]"
              />
              <span>
                Please contact me to arrange a demo of the solutions I&apos;m interested in
              </span>
            </label>
          </section>

          {formError && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700 flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 flex-shrink-0 text-[#e54834]" />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex items-center justify-end pb-10">
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-3 rounded-xl bg-[#e54834] hover:bg-[#cf3c29] text-white font-semibold text-sm shadow-sm transition-colors flex items-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              Submit feedback
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function PublicFeedbackPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-white text-slate-900 flex items-center justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-[#e54834]" />
        </div>
      }
    >
      <FeedbackFormInner />
    </Suspense>
  );
}
