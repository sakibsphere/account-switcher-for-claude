import {
  Briefcase,
  Camera,
  Cat,
  Code,
  Coffee,
  Dog,
  FlaskConical,
  Flame,
  Gamepad2,
  Globe,
  GraduationCap,
  Heart,
  House,
  Leaf,
  Moon,
  Mountain,
  Palette,
  PenTool,
  Plane,
  Rocket,
  Star,
  Sun,
  User,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { ProfileColor, ProfileIcon } from '../shared/types';
import { initials } from './format';

export const ICON_COMPONENTS: Record<Exclude<ProfileIcon, 'initials'>, LucideIcon> = {
  user: User,
  briefcase: Briefcase,
  house: House,
  code: Code,
  'graduation-cap': GraduationCap,
  rocket: Rocket,
  palette: Palette,
  heart: Heart,
  star: Star,
  coffee: Coffee,
  camera: Camera,
  leaf: Leaf,
  flame: Flame,
  globe: Globe,
  flask: FlaskConical,
  pen: PenTool,
  gamepad: Gamepad2,
  plane: Plane,
  cat: Cat,
  dog: Dog,
  mountain: Mountain,
  sun: Sun,
  moon: Moon,
  zap: Zap,
};

export const ICON_LABELS: Record<ProfileIcon, string> = {
  initials: 'Initials',
  user: 'Person',
  briefcase: 'Work',
  house: 'Home',
  code: 'Code',
  'graduation-cap': 'Study',
  rocket: 'Rocket',
  palette: 'Design',
  heart: 'Heart',
  star: 'Star',
  coffee: 'Coffee',
  camera: 'Camera',
  leaf: 'Leaf',
  flame: 'Flame',
  globe: 'Globe',
  flask: 'Research',
  pen: 'Writing',
  gamepad: 'Games',
  plane: 'Travel',
  cat: 'Cat',
  dog: 'Dog',
  mountain: 'Outdoors',
  sun: 'Sun',
  moon: 'Moon',
  zap: 'Energy',
};

export const COLOR_LABELS: Record<ProfileColor, string> = {
  terracotta: 'Terracotta',
  clay: 'Clay',
  sand: 'Sand',
  olive: 'Olive',
  sage: 'Sage',
  sky: 'Sky',
  slate: 'Slate',
  plum: 'Plum',
  rose: 'Rose',
  charcoal: 'Charcoal',
};

interface AvatarProps {
  name: string;
  icon: ProfileIcon;
  color: ProfileColor;
  size?: 'sm' | 'md' | 'lg';
  running?: boolean;
}

/** Round profile picture: a chosen icon or the account's initials on its color. */
export function Avatar({ name, icon, color, size = 'md', running = false }: AvatarProps) {
  const Icon = icon === 'initials' ? null : ICON_COMPONENTS[icon];
  const px = size === 'lg' ? 30 : size === 'sm' ? 15 : 19;
  return (
    <span className={`avatar avatar--${size} tone-${color}`} aria-hidden="true">
      {Icon ? <Icon size={px} strokeWidth={2} /> : <span className="avatar__initials">{initials(name || '?')}</span>}
      {running && <span className="avatar__dot" />}
    </span>
  );
}
