// Taxonomy & enum constants used across filters, quiz and concierge.
// Extracted from src/main.jsx (Phase 1 modularization) — behavior unchanged.
import { Car, Clock, Footprints, Landmark, Leaf, MapPin, Mountain, Snowflake, Sun, Trees, Users, Utensils, Waves } from 'lucide-react';

export const REGIONS = [
  { id: 'gilgit-baltistan', name: 'Gilgit-Baltistan', short: 'GB' },
  { id: 'khyber-pakhtunkhwa', name: 'Khyber Pakhtunkhwa', short: 'KP' },
  { id: 'punjab', name: 'Punjab', short: 'PB' },
  { id: 'sindh', name: 'Sindh', short: 'SD' },
  { id: 'balochistan', name: 'Balochistan', short: 'BL' },
  { id: 'ajk', name: 'Azad Jammu & Kashmir', short: 'AJK' },
  { id: 'islamabad', name: 'Islamabad Capital Territory', short: 'ICT' },
];

export const CATEGORIES = [
  { id: 'mountains', label: 'Mountains', icon: Mountain },
  { id: 'lakes', label: 'Lakes', icon: Waves },
  { id: 'valleys', label: 'Valleys', icon: Trees },
  { id: 'heritage', label: 'Heritage', icon: Landmark },
  { id: 'culture', label: 'Culture', icon: Users },
  { id: 'food', label: 'Food', icon: Utensils },
  { id: 'city', label: 'City breaks', icon: MapPin },
  { id: 'trekking', label: 'Trekking', icon: Footprints },
  { id: 'desert', label: 'Desert', icon: Sun },
  { id: 'coast', label: 'Coast', icon: Waves },
  { id: 'wildlife', label: 'Wildlife', icon: Leaf },
  { id: 'road-trip', label: 'Road trips', icon: Car },
  { id: 'day-trip', label: 'Day trips', icon: Clock },
];

export const SEASONS = [
  { id: 'spring', label: 'Spring', months: 'Mar–May', icon: Leaf },
  { id: 'summer', label: 'Summer', months: 'Jun–Aug', icon: Sun },
  { id: 'autumn', label: 'Autumn', months: 'Sep–Nov', icon: Trees },
  { id: 'winter', label: 'Winter', months: 'Dec–Feb', icon: Snowflake },
];

export const BUDGETS = [
  { id: 'budget', label: 'Budget-friendly' },
  { id: 'mid', label: 'Mid-range' },
  { id: 'premium', label: 'Splurge-worthy' },
];
export const STYLES = [
  { id: 'adventure', label: 'Adventure' },
  { id: 'relaxed', label: 'Slow & relaxed' },
  { id: 'cultural', label: 'Cultural' },
  { id: 'scenic', label: 'Scenic' },
  { id: 'road-trip', label: 'Road trip' },
];
export const COMPANIONS = [
  { id: 'solo', label: 'Solo' },
  { id: 'couple', label: 'Couple' },
  { id: 'family', label: 'Family' },
  { id: 'friends', label: 'Friends' },
];
export const DIFFICULTIES = [
  { id: 'easy', label: 'Easy' },
  { id: 'moderate', label: 'Moderate' },
  { id: 'challenging', label: 'Challenging' },
];
export const DURATIONS = [
  { id: 'short', label: '1–2 days', min: 1, max: 2 },
  { id: 'medium', label: '3–5 days', min: 3, max: 5 },
  { id: 'long', label: '6+ days', min: 6, max: 30 },
];

// Departure cities
export const CITIES = [
  { id: 'islamabad', name: 'Islamabad', lat: 33.6844, lng: 73.0479 },
  { id: 'lahore', name: 'Lahore', lat: 31.5204, lng: 74.3587 },
  { id: 'karachi', name: 'Karachi', lat: 24.8607, lng: 67.0011 },
  { id: 'peshawar', name: 'Peshawar', lat: 34.0151, lng: 71.5249 },
  { id: 'multan', name: 'Multan', lat: 30.1575, lng: 71.5249 },
];
