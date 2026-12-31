import { useState } from 'react';
import PropTypes from 'prop-types';
import * as LuIcons from 'react-icons/lu';
import DynamicIcon from './DynamicIcon';
import './IconPicker.scss';

const PREVIEW_COUNT = 12;

const names = (list) => list.split(' ').map((name) => `Lu${name}`);

/** Lucide line icons (react-icons/lu); the saved value is the export name. */
const CATEGORIES = [
    ['Default', names('Paperclip CloudUpload Copy Brush Pencil CircleHelp WalletCards BellOff Search Settings ThumbsDown Ban Layers Grid2X2 House Star Heart Flag Bookmark Tag Zap Sparkles Rocket Bug Eye Trash2 Link Filter Lock LockOpen')],
    ['Arrows & Navigation', names('ArrowUp ArrowDown ArrowLeft ArrowRight ArrowUpLeft ArrowUpRight ArrowDownLeft ArrowDownRight ArrowUpFromLine ArrowDownToLine ArrowLeftFromLine ArrowRightFromLine ArrowUpDown ArrowLeftRight ChevronUp ChevronDown ChevronLeft ChevronRight RefreshCw RotateCcw Undo Redo Move Shuffle Repeat Compass Navigation Map MapPin Route')],
    ['People & Users', names('User Users UserRound UsersRound UserCheck UserX UserPlus UserMinus UserCog UserSearch CircleUser Contact IdCard Handshake Baby PersonStanding Accessibility HardHat')],
    ['Communication', names('Mail MailOpen Send Inbox MessageCircle MessageSquare MessagesSquare Phone PhoneCall PhoneIncoming PhoneOutgoing Video Camera Mic Headphones Megaphone Bell BellRing AtSign Wifi Radio Rss Share2 Globe')],
    ['Files & Documents', names('File FileText FileCheck FilePlus FileX FileSearch FileSpreadsheet Folder FolderOpen Clipboard ClipboardList ClipboardCheck Book BookOpen Notebook Newspaper Archive Printer Signature Stamp Image Download Upload Save')],
    ['Time & Calendar', names('Calendar CalendarDays CalendarCheck CalendarClock CalendarPlus CalendarX Clock AlarmClock Timer Hourglass History Watch Sun Moon')],
    ['Maritime & Transport', names('Anchor Ship ShipWheel Sailboat LifeBuoy Waves Warehouse TowerControl Container Package PackageCheck Forklift Truck Car Bus TrainFront Plane PlaneTakeoff PlaneLanding Fuel Construction Wrench Hammer Factory')],
    ['Business & Finance', names('Briefcase Building Building2 Landmark Store ShoppingCart ShoppingBag CreditCard Wallet Banknote Coins DollarSign Receipt Calculator ChartBar ChartLine ChartPie TrendingUp TrendingDown Target Award Trophy Scale Percent')],
    ['Status & Warning', names('Check CircleCheck X CircleX Plus CirclePlus Minus CircleMinus Info TriangleAlert CircleAlert OctagonAlert Shield ShieldCheck ShieldAlert Siren Flame ThumbsUp Activity Loader Pause Play')],
    ['All icons', Object.keys(LuIcons)],
];

const ALL_KEYS = [...new Set(CATEGORIES.flatMap(([, keys]) => keys))];

const toLabel = (key) => key.slice(2).replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();

/**
 * Floating icon picker: filter across the whole set, or browse categories with "Show all".
 */
const IconPicker = ({ isOpen, selectedIconKey, onSelect }) => {
    const [filter, setFilter] = useState('');
    const [openCategory, setOpenCategory] = useState(null);

    if (!isOpen) return null;

    const query = filter.trim().toLowerCase().replace(/\s+/g, '');
    const sections = query
        ? [['Results', ALL_KEYS.filter((key) => key.slice(2).toLowerCase().includes(query))]]
        : CATEGORIES;

    return (
        <div className="icon-picker-popup icon-picker-grouped" role="dialog" aria-label="Choose icon">
            <input
                type="text"
                className="icon-picker-filter"
                placeholder="Filter"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                autoComplete="off"
                onMouseDown={(e) => e.stopPropagation()}
            />
            <div className="icon-picker-scroll">
                {sections.map(([title, keys]) => {
                    const expanded = Boolean(query) || openCategory === title;
                    const previewCount = title === 'All icons' ? 0 : PREVIEW_COUNT;
                    return (
                        <section key={title}>
                            <div className="icon-picker-section-header">
                                <span>{title}</span>
                                {!query && (
                                    <button
                                        type="button"
                                        aria-expanded={expanded}
                                        onClick={() => setOpenCategory(expanded ? null : title)}
                                    >
                                        {expanded ? 'Show less' : 'Show all'}
                                    </button>
                                )}
                            </div>
                            <div className="icon-picker-grid">
                                {(expanded ? keys : keys.slice(0, previewCount)).map((key) => {
                                    const selected = selectedIconKey === key;
                                    return (
                                        <button
                                            key={key}
                                            type="button"
                                            className={`icon-picker-item ${selected ? 'selected' : ''}`}
                                            onClick={() => {
                                                onSelect(key);
                                                setFilter('');
                                            }}
                                            title={toLabel(key)}
                                            aria-label={toLabel(key)}
                                            aria-pressed={selected}
                                        >
                                            <DynamicIcon iconKey={key} size={20} />
                                        </button>
                                    );
                                })}
                            </div>
                        </section>
                    );
                })}
                {query && sections[0][1].length === 0 && (
                    <div className="icon-picker-empty">No icons match your filter.</div>
                )}
            </div>
        </div>
    );
};

IconPicker.propTypes = {
    isOpen: PropTypes.bool.isRequired,
    selectedIconKey: PropTypes.string,
    onSelect: PropTypes.func.isRequired,
};

export default IconPicker;
