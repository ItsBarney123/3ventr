import {
  BriefcaseBusiness,
  Clapperboard,
  Drama,
  Dumbbell,
  Hammer,
  Landmark,
  Music2,
  Palette,
  Presentation,
  Sparkles,
  SunMedium,
  UtensilsCrossed,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import type { EventCategory } from "@/lib/events";

export const CATEGORY_ICONS: Record<EventCategory, LucideIcon> = {
  party: Music2,
  lecture: Presentation,
  workshop: Hammer,
  tryout: Sparkles,
  sightseeing: Landmark,
  culture: Palette,
  performance: Drama,
  film: Clapperboard,
  gastronomy: UtensilsCrossed,
  business: BriefcaseBusiness,
  leisure: SunMedium,
  community: UsersRound,
  sport: Dumbbell,
};

export function CategoryIcon({
  category,
  className,
  strokeWidth = 2.2,
}: {
  category: EventCategory;
  className?: string;
  strokeWidth?: number;
}) {
  const Icon = CATEGORY_ICONS[category];
  return <Icon className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
}
