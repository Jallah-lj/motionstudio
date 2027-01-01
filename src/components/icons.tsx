import {
  Ban, Clapperboard, Heart, History, ArrowLeftRight, ListMusic, TrendingUp, ChartSpline, Crosshair, SunMedium, Bold, CaseLower, CaseSensitive, CaseUpper, ClipboardPaste, FoldHorizontal, Highlighter, CirclePause, Italic, Rewind, Ruler, Grid3x3,
  AudioWaveform, Brush, Eraser, Mic, Palette, Pencil,
  Bookmark, Globe,
  ALargeSmall, Captions, Contrast, Gauge, Sparkles, UserRoundX,
  ArrowLeft, ArrowRight, AudioLines, Blend, Braces, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Circle, CircleAlert, Cloud, CloudUpload, Columns3, Copy, Diamond, Download, Eye, EyeOff, FilePlus,
  FileDown, Film, FolderOpen, Group, Image, ImagePlay, Layers2, LibraryBig, Link, Lock, LockOpen, LogOut, Magnet, Mail, Maximize, Minus, Monitor, MonitorDown, Moon, MousePointer2, Music, PanelRight,
  ChevronsLeftRight, ChevronsRightLeft, Ellipsis, Shapes, SlidersHorizontal,
  MessageSquareWarning, Pause, Play, Plus, Snowflake, Proportions, Redo2, RefreshCw, Save, Scissors, Search, SkipBack, Spline, Square, Share, Smartphone, Sticker, Sun, Trash2, Type, Undo2, Upload, User, Volume2, VolumeX, WandSparkles, X,
} from 'lucide-react'
import type { LucideIcon, LucideProps } from 'lucide-react'

/**
 * Every icon in the app, by what it means here. They all come from Lucide, so they
 * share one grid, line weight and corner style; change an icon in this file only.
 */
function icon(Glyph: LucideIcon, { solid = false } = {}) {
  return function AppIcon(props: LucideProps) {
    return <Glyph size={16} strokeWidth={2} fill={solid ? 'currentColor' : 'none'} aria-hidden="true" focusable="false" {...props} />
  }
}

export const Icons = {
  // Drawing tools and layer types
  Select: icon(MousePointer2),
  Rectangle: icon(Square),
  Circle: icon(Circle),
  Text: icon(Type),
  Image: icon(Image),
  Library: icon(LibraryBig),
  Shapes: icon(Shapes),
  Media: icon(FolderOpen),
  TextStyles: icon(ALargeSmall),
  Sparkles: icon(Sparkles),
  Speed: icon(Gauge),
  Look: icon(Contrast),
  Retouch: icon(Brush),
  CutOut: icon(UserRoundX),
  Adjust: icon(SlidersHorizontal),
  More: icon(Ellipsis),

  // Library sections
  Music: icon(Music),
  Heart: icon(Heart),
  HeartFull: icon(Heart, { solid: true }),
  Recent: icon(History),
  Change: icon(ArrowLeftRight),
  MyMusic: icon(ListMusic),
  Charts: icon(TrendingUp),
  Globe: icon(Globe),
  SoundEffect: icon(AudioLines),
  Transition: icon(Blend),
  Blend: icon(Blend),
  Sticker: icon(Sticker),
  Effect: icon(Snowflake),
  Search: icon(Search),
  Microphone: icon(Mic),
  Brand: icon(Palette),
  Production: icon(Clapperboard),

  // Playback: solid, like the buttons on any player
  Play: icon(Play, { solid: true }),
  Pause: icon(Pause, { solid: true }),
  Stop: icon(Square, { solid: true }),
  SkipBack: icon(SkipBack, { solid: true }),
  Sound: icon(Volume2),
  SoundOff: icon(VolumeX),

  // Editing
  Undo: icon(Undo2),
  Redo: icon(Redo2),
  Duplicate: icon(Copy),
  Trash: icon(Trash2),
  Scissors: icon(Scissors),
  Brush: icon(Brush),
  Eraser: icon(Eraser),
  Pencil: icon(Pencil),
  Group: icon(Group),
  Eye: icon(Eye),
  EyeOff: icon(EyeOff),
  Lock: icon(Lock),
  Unlock: icon(LockOpen),

  // Animation
  Diamond: icon(Diamond),
  DiamondFilled: icon(Diamond, { solid: true }),
  Curve: icon(Spline),
  Marker: icon(Bookmark),
  Captions: icon(Captions),
  Beats: icon(AudioWaveform),
  Onion: icon(Layers2),

  Graph: icon(ChartSpline),
  Track: icon(Crosshair),
  None: icon(Ban),
  Adjustment: icon(SunMedium),
  AutoEdit: icon(WandSparkles),
  Resize: icon(Proportions),

  // View
  Plus: icon(Plus),
  Minus: icon(Minus),
  Fit: icon(Maximize),
  Widen: icon(ChevronsLeftRight),
  Narrow: icon(ChevronsRightLeft),
  Magnet: icon(Magnet),
  /** Clips that stay side by side. */
  Joined: icon(Columns3),
  RippleDelete: icon(FoldHorizontal),
  Freeze: icon(CirclePause),
  Reverse: icon(Rewind),
  SafeZone: icon(Smartphone),
  Thirds: icon(Grid3x3),
  Ruler: icon(Ruler),
  Uppercase: icon(CaseUpper),
  Lowercase: icon(CaseLower),
  TitleCase: icon(CaseSensitive),
  Highlighter: icon(Highlighter),
  Paste: icon(ClipboardPaste),
  Bold: icon(Bold),
  Italic: icon(Italic),
  Panel: icon(PanelRight),
  Sun: icon(Sun),
  Moon: icon(Moon),
  Monitor: icon(Monitor),

  // Projects and files
  File: icon(FilePlus),
  Save: icon(Save),
  Projects: icon(FolderOpen),
  Download: icon(Download),
  Upload: icon(Upload),
  SaveFile: icon(FileDown),
  Link: icon(Link),
  Share: icon(Share),
  Phone: icon(Smartphone),
  Video: icon(Film),
  Gif: icon(ImagePlay),
  Code: icon(Braces),
  DesktopApp: icon(MonitorDown),

  // Account
  User: icon(User),
  Mail: icon(Mail),
  Cloud: icon(Cloud),
  CloudUpload: icon(CloudUpload),
  Sync: icon(RefreshCw),
  SignOut: icon(LogOut),

  // General
  Report: icon(MessageSquareWarning),
  Check: icon(Check),
  Alert: icon(CircleAlert),
  Close: icon(X),
  Back: icon(ArrowLeft),
  ArrowRight: icon(ArrowRight),
  ChevronUp: icon(ChevronUp),
  ChevronDown: icon(ChevronDown),
  ChevronLeft: icon(ChevronLeft),
  ChevronRight: icon(ChevronRight),
}
