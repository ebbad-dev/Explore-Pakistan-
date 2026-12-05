// Destination-recommendation quiz questions.
// Extracted from src/main.jsx (Phase 1) — content unchanged.
import { Compass, Landmark, Mountain, Trees, Utensils } from 'lucide-react';
import { SEASONS, CITIES, COMPANIONS } from './taxonomy.js';

export const QUIZ_QUESTIONS = [
  {
    id: 'vibe', title: 'What kind of trip are you dreaming of?', type: 'single',
    options: [
      { id: 'mountains', label: 'Big mountain views', icon: Mountain },
      { id: 'history', label: 'History and old cities', icon: Landmark },
      { id: 'calm', label: 'Somewhere calm and green', icon: Trees },
      { id: 'wild', label: 'Wild, empty landscapes', icon: Compass },
      { id: 'food', label: 'Food and city life', icon: Utensils },
    ],
  },
  {
    id: 'interests', title: 'Which of these would you enjoy?', hint: 'Choose any that apply.', type: 'multi', optional: true,
    options: [
      { id: 'lakes', label: 'Lakes' }, { id: 'trekking', label: 'Hiking' }, { id: 'heritage', label: 'Forts and ruins' },
      { id: 'culture', label: 'Local culture' }, { id: 'food', label: 'Food' }, { id: 'desert', label: 'Desert' },
      { id: 'coast', label: 'Coast' }, { id: 'wildlife', label: 'Wildlife' },
    ],
  },
  {
    id: 'days', title: 'How many days do you have?', type: 'single',
    options: [{ id: '2', label: 'A weekend (1–2)' }, { id: '4', label: '3–5 days' }, { id: '7', label: 'About a week' }, { id: '10', label: '8 days or more' }],
  },
  {
    id: 'season', title: 'When are you travelling?', type: 'single',
    options: [...SEASONS.map((s) => ({ id: s.id, label: `${s.label} (${s.months})`, icon: s.icon })), { id: 'any', label: 'Not sure yet' }],
  },
  {
    id: 'budget', title: 'What budget feels right?', type: 'single',
    options: [{ id: 'budget', label: 'Keep it lean' }, { id: 'mid', label: 'Comfortable' }, { id: 'premium', label: 'Treat ourselves' }],
  },
  {
    id: 'from', title: 'Where will you start from?', type: 'single',
    options: [...CITIES.map((c) => ({ id: c.id, label: c.name })), { id: 'other', label: 'Somewhere else' }],
  },
  {
    id: 'group', title: 'Who’s coming?', type: 'single',
    options: COMPANIONS.map((c) => ({ id: c.id, label: c.label })),
  },
  {
    id: 'effort', title: 'How much effort are you up for?', type: 'single',
    options: [
      { id: 'easy', label: 'Easy — short walks and good roads' },
      { id: 'moderate', label: 'Some jeep tracks and hikes' },
      { id: 'challenging', label: 'Long hikes and rough roads' },
    ],
  },
];

