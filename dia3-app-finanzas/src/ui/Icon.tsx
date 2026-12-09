import {
  LuHouse, LuList, LuChartPie, LuLandmark, LuGraduationCap, LuSettings, LuUpload, LuPlus, LuSearch, LuX,
  LuChevronLeft, LuChevronRight, LuArrowUpRight, LuArrowDownRight, LuPlugZap, LuShoppingBasket, LuUtensils,
  LuCar, LuRepeat, LuHeartPulse, LuTicket, LuShoppingBag, LuShield, LuReceipt, LuCircleDashed, LuBriefcase,
  LuCirclePlus, LuArrowLeftRight, LuPiggyBank, LuTrendingUp, LuTrendingDown, LuAward, LuCircleAlert, LuWallet,
  LuTrash2, LuCheck, LuInfo, LuCalendarClock, LuLayoutGrid, LuUser, LuMoon, LuSun, LuMonitor, LuDownload,
  LuKeyRound, LuCircleHelp,
} from 'react-icons/lu';
import type { IconType } from 'react-icons';

// Nombres de icono lucide (los que guardan las categorías) → componente.
const MAP: Record<string, IconType> = {
  house: LuHouse, list: LuList, 'chart-pie': LuChartPie, landmark: LuLandmark, 'graduation-cap': LuGraduationCap,
  settings: LuSettings, upload: LuUpload, plus: LuPlus, search: LuSearch, x: LuX, 'chevron-left': LuChevronLeft,
  'chevron-right': LuChevronRight, 'arrow-up-right': LuArrowUpRight, 'arrow-down-right': LuArrowDownRight,
  'plug-zap': LuPlugZap, 'shopping-basket': LuShoppingBasket, utensils: LuUtensils, car: LuCar, repeat: LuRepeat,
  'heart-pulse': LuHeartPulse, ticket: LuTicket, 'shopping-bag': LuShoppingBag, shield: LuShield, receipt: LuReceipt,
  'circle-dashed': LuCircleDashed, briefcase: LuBriefcase, 'plus-circle': LuCirclePlus, 'arrow-left-right': LuArrowLeftRight,
  'piggy-bank': LuPiggyBank, 'trending-up': LuTrendingUp, 'trending-down': LuTrendingDown, award: LuAward,
  'alert-circle': LuCircleAlert, wallet: LuWallet, trash: LuTrash2, check: LuCheck, info: LuInfo,
  'calendar-clock': LuCalendarClock, grid: LuLayoutGrid, user: LuUser, moon: LuMoon, sun: LuSun, monitor: LuMonitor,
  download: LuDownload, key: LuKeyRound, help: LuCircleHelp,
};

export function Icon({ name, size = 20, className, label }: { name: string; size?: number; className?: string; label?: string }) {
  const C = MAP[name] ?? LuCircleDashed;
  return <C size={size} strokeWidth={1.5} className={className} aria-hidden={label ? undefined : true} aria-label={label} />;
}

export const ICON_NAMES = Object.keys(MAP);
