import './env.js';
import { GoogleGenAI } from '@google/genai';
import { AppError } from '../utils/errors.js';

let client = null;
let testClientOverride = null;
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const RETIRED_MODELS = new Set(['gemini-2.5-flash']);

export function setGeminiClientForTest(mockClient) {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('setGeminiClientForTest is restricted to NODE_ENV=test');
  }
  testClientOverride = mockClient || null;
}

export function isGeminiConfigured() {
  if (process.env.NODE_ENV === 'test' && testClientOverride) {
    return true;
  }
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
}

export function getGeminiModel() {
  const configured = process.env.GEMINI_MODEL?.trim();
  if (!configured || RETIRED_MODELS.has(configured)) {
    return DEFAULT_GEMINI_MODEL;
  }
  return configured;
}

export function getGeminiClient() {
  if (process.env.NODE_ENV === 'test' && testClientOverride) {
    return testClientOverride;
  }
  if (!isGeminiConfigured()) {
    throw new AppError(
      503,
      'AI_NOT_CONFIGURED',
      'Visual Intelligence AI service is not configured on the backend server.'
    );
  }
  if (!client) {
    client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY.trim() });
  }
  return client;
}
