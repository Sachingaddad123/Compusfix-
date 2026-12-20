import { GoogleGenAI } from '@google/genai';
import { COMPLAINT_CATEGORIES, COMPLAINT_PRIORITIES, DEFAULT_DEPARTMENTS } from '../lib/constants.ts';
import type { AIAnalysisResult } from '../types.ts';

const getClient = () => {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('AI features are currently unavailable.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
};

export async function analyzeComplaintWithGemini(input: {
  title: string;
  description: string;
  location: string;
  department: string;
  existingComplaints: Array<{ referenceId: string; title: string; category: string; location: string; status: string }>;
}): Promise<AIAnalysisResult> {
  const ai = getClient();
  const categoriesList = COMPLAINT_CATEGORIES.join(', ');
  const departmentsList = DEFAULT_DEPARTMENTS.map((d) => d.name).join(', ');
  const recentSummary = input.existingComplaints
    .slice(0, 20)
    .map((c) => `${c.referenceId} | ${c.category} | ${c.location} | ${c.status} | ${c.title}`)
    .join('\n');

  const prompt = [
    `Analyze this college campus complaint and provide structured triage recommendations for administrative review.`,
    `Title: ${input.title}`,
    `Location: ${input.location}`,
    `Reported Department: ${input.department}`,
    `Description: ${input.description}`,
    ``,
    `Allowed Categories: ${categoriesList}`,
    `Allowed Priorities: ${COMPLAINT_PRIORITIES.join(', ')}`,
    `Allowed Departments: ${departmentsList}`,
    ``,
    `Recent Existing Complaints (check for potential duplicates):`,
    recentSummary || 'None available.',
  ].join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: prompt,
    system_instruction:
      'You are an academic campus facilities triage assistant. Classify complaints accurately, recommend priority conservatively (use Urgent only for safety, power outage, major water leak, or campus-wide network outage), suggest the most appropriate responsible department, write a concise 1-2 sentence summary, and identify a potential duplicate referenceId only if the issue clearly matches the same location and problem. Do not reject or resolve complaints.',
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          suggestedCategory: { type: 'string' },
          recommendedPriority: {
            type: 'string',
            enum: ['Low', 'Medium', 'High', 'Urgent'],
          },
          recommendedDepartment: { type: 'string' },
          summary: { type: 'string' },
          potentialDuplicateRef: { type: ['string', 'null'] },
          rationale: { type: 'string' },
        },
        required: [
          'suggestedCategory',
          'recommendedPriority',
          'recommendedDepartment',
          'summary',
          'potentialDuplicateRef',
          'rationale',
        ],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('AI returned an empty triage response.');
  }
  const parsed = JSON.parse(text) as AIAnalysisResult;
  const safeCategory = COMPLAINT_CATEGORIES.includes(parsed.suggestedCategory as (typeof COMPLAINT_CATEGORIES)[number])
    ? parsed.suggestedCategory
    : 'Other';
  const safePriority = COMPLAINT_PRIORITIES.includes(parsed.recommendedPriority)
    ? parsed.recommendedPriority
    : 'Medium';
  return {
    suggestedCategory: safeCategory,
    recommendedPriority: safePriority,
    recommendedDepartment: parsed.recommendedDepartment || input.department,
    summary: parsed.summary || input.title,
    potentialDuplicateRef: parsed.potentialDuplicateRef || null,
    rationale: parsed.rationale || '',
  };
}

export async function improveComplaintDescription(input: {
  title: string;
  category: string;
  location: string;
  draft: string;
}): Promise<string> {
  const ai = getClient();
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: `Title: ${input.title}\nCategory: ${input.category}\nLocation: ${input.location}\nDraft description: ${input.draft}`,
    system_instruction:
      'Rewrite the college facility complaint draft into a clear, polite, objective, actionable description (3-5 concise sentences) so maintenance staff can diagnose and resolve it quickly. Keep all facts strictly grounded in the draft—do not invent room numbers, dates, or damage not mentioned.',
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('AI returned an empty response.');
  }
  return text;
}

export async function generateAdminInsights(statsSummary: Record<string, unknown>): Promise<string> {
  const ai = getClient();
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: `Live CampusFix database metrics:\n${JSON.stringify(statsSummary, null, 2)}`,
    system_instruction:
      'Provide a concise executive operations briefing (4 short plain-text bullet points, no markdown headings, no invented numbers) based strictly on the provided live college complaint statistics. Highlight bottlenecks, urgent volume, department concentration, and one practical staffing recommendation.',
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('AI returned an empty briefing.');
  }
  return text;
}
