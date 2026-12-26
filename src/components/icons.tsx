import { HugeiconsIcon, type HugeiconsIconProps, type IconSvgElement } from "@hugeicons/react";
import {
  Alert02Icon, ArrowDown01Icon, ArrowLeft01Icon, ArrowRight01Icon, ArrowUp01Icon, ArrowUpRight01Icon, Attachment01Icon, Beach02Icon, Building03Icon,
  Calendar01Icon, Calendar03Icon, Cancel01Icon, CancelCircleIcon, CheckmarkCircle02Icon, Clock01Icon, CloudAlertIcon,
  CloudCheckIcon, Comment01Icon, Copy01Icon, DashedLineCircleIcon, Delete02Icon, Download04Icon, EraserIcon, Home03Icon, InboxIcon,
  InformationCircleIcon, Loading03Icon, Logout03Icon, Luggage01Icon, Menu01Icon, MoreHorizontalIcon, PencilEdit02Icon,
  PlusSignIcon, Search01Icon, Settings02Icon, SidebarLeftIcon, SquareLock02Icon, TaskDone01Icon, Tick02Icon, TradeDownIcon, TradeUpIcon, UndoIcon, UserIcon,
  UserMultipleIcon, ViewIcon, ViewOffSlashIcon, ChartLineData01Icon,
} from "@hugeicons/core-free-icons";

/**
 * Icônes de l'application : Hugeicons, jeu gratuit, trait arrondi.
 * Les écrans importent d'ici : changer un dessin, l'épaisseur ou la bibliothèque se fait dans ce seul fichier.
 */
export type IconProps = Omit<HugeiconsIconProps, "icon">;
export type Icon = (props: IconProps) => React.ReactNode;

const make = (icon: IconSvgElement): Icon =>
  function Icon(props) {
    return <HugeiconsIcon icon={icon} strokeWidth={1.75} {...props} />;
  };

export const Warning = make(Alert02Icon);
export const Beach = make(Beach02Icon);
export const Building = make(Building03Icon);
export const CalendarDays = make(Calendar03Icon);
export const CalendarTeam = make(Calendar01Icon);
export const Check = make(Tick02Icon);
export const ChevronDown = make(ArrowDown01Icon);
export const ArrowUpRight = make(ArrowUpRight01Icon);
export const ChevronLeft = make(ArrowLeft01Icon);
export const ChevronRight = make(ArrowRight01Icon);
export const ChevronUp = make(ArrowUp01Icon);
export const ChartLine = make(ChartLineData01Icon);
export const CircleCheck = make(CheckmarkCircle02Icon);
export const CircleDashed = make(DashedLineCircleIcon);
export const CircleX = make(CancelCircleIcon);
export const ClipboardCheck = make(TaskDone01Icon);
export const Clock = make(Clock01Icon);
export const CloudAlert = make(CloudAlertIcon);
export const CloudCheck = make(CloudCheckIcon);
export const Comment = make(Comment01Icon);
export const Copy = make(Copy01Icon);
export const Download = make(Download04Icon);
export const Eraser = make(EraserIcon);
export const Eye = make(ViewIcon);
export const EyeOff = make(ViewOffSlashIcon);
export const Home = make(Home03Icon);
export const Inbox = make(InboxIcon);
export const Info = make(InformationCircleIcon);
export const Loader = make(Loading03Icon);
export const Lock = make(SquareLock02Icon);
export const LogOut = make(Logout03Icon);
export const Luggage = make(Luggage01Icon);
export const Menu = make(Menu01Icon);
export const MoreHorizontal = make(MoreHorizontalIcon);
export const Paperclip = make(Attachment01Icon);
export const Pencil = make(PencilEdit02Icon);
export const Plus = make(PlusSignIcon);
export const Search = make(Search01Icon);
export const Settings = make(Settings02Icon);
export const SidebarToggle = make(SidebarLeftIcon);
export const Trash = make(Delete02Icon);
export const TrendDown = make(TradeDownIcon);
export const TrendUp = make(TradeUpIcon);
export const Undo = make(UndoIcon);
export const User = make(UserIcon);
export const Users = make(UserMultipleIcon);
export const X = make(Cancel01Icon);
