import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import useSWR from 'swr';
import { getAssignments } from '../../../services/assignmentApi';

const DAYS_OF_WEEK = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
];

/**
 * Normalizes a Date or date string to 'YYYY-MM-DD' in local time.
 */
const toDateKey = (date) => {
    if (!date) return '';
    const d = new Date(date);
    if (isNaN(d.getTime())) return '';
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

/**
 * Calculates human-readable urgency label and style.
 */
const getUrgencyInfo = (dueDate) => {
    if (!dueDate) return null;
    const now = new Date();
    const due = new Date(dueDate);
    
    // Normalize to midnight for fair day-based comparison
    const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const dueMid = new Date(due.getFullYear(), due.getMonth(), due.getDate()).getTime();
    const diffDays = Math.round((dueMid - todayMid) / (1000 * 60 * 60 * 24));

    if (diffDays < 0) {
        return {
            text: 'Overdue',
            colorClass: 'bg-rose-500/10 text-rose-700 border-rose-300',
            badgeBg: 'bg-rose-500',
            isUrgent: true,
            days: diffDays
        };
    }
    if (diffDays === 0) {
        return {
            text: 'Due today',
            colorClass: 'bg-rose-500/15 text-rose-700 border-rose-400 font-semibold',
            badgeBg: 'bg-rose-500',
            isUrgent: true,
            days: 0
        };
    }
    if (diffDays === 1) {
        return {
            text: 'Due tomorrow',
            colorClass: 'bg-amber-500/15 text-amber-800 border-amber-400 font-semibold',
            badgeBg: 'bg-amber-500',
            isUrgent: true,
            days: 1
        };
    }
    if (diffDays === 2) {
        return {
            text: 'Due in 2 days',
            colorClass: 'bg-amber-500/15 text-amber-800 border-amber-400 font-semibold',
            badgeBg: 'bg-amber-500',
            isUrgent: true,
            days: 2
        };
    }
    return {
        text: `Due in ${diffDays} days`,
        colorClass: 'bg-primary/10 text-primary border-primary/20',
        badgeBg: 'bg-primary',
        isUrgent: false,
        days: diffDays
    };
};

const DeadlineCalendar = ({ initialAssignments = null }) => {
    const navigate = useNavigate();
    const [currentDate, setCurrentDate] = useState(() => new Date());
    const [hoveredDateKey, setHoveredDateKey] = useState(null);

    // Fetch assignments if not supplied via props
    const { data: fetchedAssignments, isLoading } = useSWR(
        initialAssignments ? null : 'assignments',
        () => getAssignments()
    );

    const assignments = initialAssignments || fetchedAssignments || [];

    // Map assignments by 'YYYY-MM-DD'
    const assignmentsByDate = useMemo(() => {
        const map = {};
        assignments.forEach((assignment) => {
            if (assignment?.dueDate) {
                const key = toDateKey(assignment.dueDate);
                if (key) {
                    if (!map[key]) map[key] = [];
                    map[key].push(assignment);
                }
            }
        });
        return map;
    }, [assignments]);

    // Upcoming assignments (today and future) sorted by date
    const upcomingAssignments = useMemo(() => {
        const todayMid = new Date();
        todayMid.setHours(0, 0, 0, 0);

        return [...assignments]
            .filter((a) => {
                if (!a.dueDate) return false;
                const d = new Date(a.dueDate);
                return !isNaN(d.getTime()) && d >= todayMid;
            })
            .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate))
            .slice(0, 3);
    }, [assignments]);

    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();

    // Calendar grid calculations (Monday start)
    const { daysMatrix, todayKey } = useMemo(() => {
        const firstDayOfMonth = new Date(year, month, 1);
        const lastDayOfMonth = new Date(year, month + 1, 0);

        // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
        // Convert to Monday = 0, ..., Sunday = 6
        let firstDayIndex = firstDayOfMonth.getDay() - 1;
        if (firstDayIndex === -1) firstDayIndex = 6;

        const totalDays = lastDayOfMonth.getDate();
        const prevMonthLastDay = new Date(year, month, 0).getDate();

        const days = [];

        // Previous month days
        for (let i = firstDayIndex - 1; i >= 0; i--) {
            const dayNum = prevMonthLastDay - i;
            const d = new Date(year, month - 1, dayNum);
            days.push({
                dayNumber: dayNum,
                dateKey: toDateKey(d),
                isCurrentMonth: false
            });
        }

        // Current month days
        for (let i = 1; i <= totalDays; i++) {
            const d = new Date(year, month, i);
            days.push({
                dayNumber: i,
                dateKey: toDateKey(d),
                isCurrentMonth: true
            });
        }

        // Next month days to fill up to grid of 35 or 42
        const remaining = (7 - (days.length % 7)) % 7;
        for (let i = 1; i <= remaining; i++) {
            const d = new Date(year, month + 1, i);
            days.push({
                dayNumber: i,
                dateKey: toDateKey(d),
                isCurrentMonth: false
            });
        }

        return {
            daysMatrix: days,
            todayKey: toDateKey(new Date())
        };
    }, [year, month]);

    const handlePrevMonth = () => {
        setCurrentDate(new Date(year, month - 1, 1));
    };

    const handleNextMonth = () => {
        setCurrentDate(new Date(year, month + 1, 1));
    };

    const handleResetToday = () => {
        setCurrentDate(new Date());
    };

    const isViewingCurrentMonth = 
        new Date().getFullYear() === year && new Date().getMonth() === month;

    return (
        <div className="anime-hud-card p-5 flex flex-col gap-4">
            {/* Header: Title, Month Navigation */}
            <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
                <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-rose-500 dark:text-rose-400 text-[20px]">calendar_month</span>
                    <h4 className="font-bold text-sm text-on-surface">Calendar</h4>
                </div>

                <div className="flex items-center gap-1.5">
                    {!isViewingCurrentMonth && (
                        <button
                            type="button"
                            onClick={handleResetToday}
                            className="text-[11px] font-semibold text-rose-500 dark:text-rose-400 px-2 py-0.5 rounded-full hover:bg-rose-500/10 transition-colors"
                        >
                            Today
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={handlePrevMonth}
                        aria-label="Previous Month"
                        className="p-1 rounded-lg hover:bg-surface-container text-on-surface-variant transition-colors"
                    >
                        <span className="material-symbols-outlined text-[18px]">chevron_left</span>
                    </button>
                    <span className="text-xs font-bold text-on-surface min-w-[90px] text-center">
                        {MONTH_NAMES[month]} {year}
                    </span>
                    <button
                        type="button"
                        onClick={handleNextMonth}
                        aria-label="Next Month"
                        className="p-1 rounded-lg hover:bg-surface-container text-on-surface-variant transition-colors"
                    >
                        <span className="material-symbols-outlined text-[18px]">chevron_right</span>
                    </button>
                </div>
            </div>

            {/* Weekday Labels (M, T, W, T, F, S, S) */}
            <div className="grid grid-cols-7 text-center">
                {DAYS_OF_WEEK.map((day, idx) => (
                    <div 
                        key={idx} 
                        className={`text-[11px] font-bold py-1 ${idx >= 5 ? 'text-rose-400' : 'text-on-surface-variant'}`}
                    >
                        {day}
                    </div>
                ))}
            </div>

            {/* Calendar Days Grid */}
            <div className="grid grid-cols-7 gap-1 text-center relative">
                {daysMatrix.map((item, idx) => {
                    const dayAssignments = assignmentsByDate[item.dateKey] || [];
                    const hasDeadlines = dayAssignments.length > 0;
                    const isToday = item.dateKey === todayKey;
                    const isHovered = hoveredDateKey === item.dateKey;

                    // Determine most urgent deadline on this day
                    const mostUrgent = hasDeadlines
                        ? dayAssignments
                              .map((a) => getUrgencyInfo(a.dueDate))
                              .filter(Boolean)
                              .sort((a, b) => a.days - b.days)[0]
                        : null;

                    const isNearUrgent = mostUrgent?.days !== undefined && mostUrgent.days >= 0 && mostUrgent.days <= 2;

                    return (
                        <div
                            key={idx}
                            onMouseEnter={() => hasDeadlines && setHoveredDateKey(item.dateKey)}
                            onMouseLeave={() => setHoveredDateKey(null)}
                            className="relative flex justify-center items-center py-0.5"
                        >
                            {item.isCurrentMonth ? (
                                <button
                                    type="button"
                                    tabIndex={hasDeadlines ? 0 : -1}
                                    onClick={() => {
                                        if (hasDeadlines && dayAssignments[0]?._id) {
                                            navigate('/assignments', {
                                                state: { selectedId: dayAssignments[0]._id }
                                            });
                                        }
                                    }}
                                    className={`
                                        w-8 h-8 rounded-full flex flex-col items-center justify-center text-xs transition-all relative
                                        text-on-surface
                                        ${isToday && !hasDeadlines ? 'ring-2 ring-primary/40 font-bold bg-primary/5 text-primary' : ''}
                                        ${hasDeadlines ? (
                                            isNearUrgent
                                                ? 'bg-amber-500/20 text-amber-900 font-bold border border-amber-500/50 shadow-sm hover:scale-110 cursor-pointer'
                                                : 'bg-primary/15 text-primary font-bold border border-primary/30 shadow-sm hover:scale-110 cursor-pointer'
                                        ) : 'hover:bg-surface-container'}
                                    `}
                                >
                                    <span>{item.dayNumber}</span>

                                    {/* Urgency Dot Indicator */}
                                    {hasDeadlines && (
                                        <span
                                            className={`absolute bottom-0.5 w-1.5 h-1.5 rounded-full ${
                                                isNearUrgent ? 'bg-amber-600 animate-pulse' : 'bg-primary'
                                            }`}
                                        />
                                    )}
                                </button>
                            ) : (
                                <span className="w-8 h-8 rounded-full flex items-center justify-center text-xs text-on-surface-variant/35">
                                    {item.dayNumber}
                                </span>
                            )}

                            {/* Hover Tooltip / Popover showing Subject & Assignment info */}
                            {hasDeadlines && isHovered && (
                                <div
                                    className={`absolute z-30 bottom-full mb-2 w-56 sm:w-64 max-w-[calc(100vw-3rem)] bg-surface-container-lowest border border-outline-variant rounded-xl p-3 shadow-xl text-left pointer-events-auto animate-in fade-in zoom-in-95 duration-150 ${
                                        idx % 7 <= 1 
                                            ? 'left-0 translate-x-0' 
                                            : idx % 7 >= 5 
                                                ? 'right-0 left-auto translate-x-0' 
                                                : 'left-1/2 -translate-x-1/2'
                                    }`}
                                >
                                    <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-outline-variant/60">
                                        <span className="text-[10px] font-bold tracking-wider uppercase text-on-surface-variant">
                                            {new Date(item.dateKey).toLocaleDateString(undefined, {
                                                month: 'short',
                                                day: 'numeric'
                                            })}
                                        </span>
                                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${mostUrgent?.colorClass}`}>
                                            {mostUrgent?.text}
                                        </span>
                                    </div>

                                    <div className="space-y-2 max-h-48 overflow-y-auto custom-scrollbar">
                                        {dayAssignments.map((assignment) => (
                                            <div
                                                key={assignment._id || assignment.title}
                                                onClick={() => {
                                                    navigate('/assignments', {
                                                        state: { selectedId: assignment._id }
                                                    });
                                                }}
                                                className="p-2 rounded-lg bg-surface-container/60 hover:bg-surface-container transition-colors cursor-pointer border border-outline-variant/40"
                                            >
                                                <div className="flex items-center gap-1.5 mb-1">
                                                    <span className="material-symbols-outlined text-primary text-[14px]">
                                                        menu_book
                                                    </span>
                                                    <span className="text-[11px] font-bold text-primary truncate">
                                                        {assignment.subjectId?.name || assignment.subjectName || 'Subject Assignment'}
                                                    </span>
                                                </div>
                                                <p className="text-xs font-semibold text-on-surface line-clamp-1">
                                                    {assignment.title}
                                                </p>
                                                <div className="flex items-center justify-between mt-1 pt-1 border-t border-outline-variant/30 text-[10px] text-on-surface-variant">
                                                    <span>{assignment.category || 'Assignment'}</span>
                                                    <span className="font-semibold text-primary hover:underline">
                                                        View Details →
                                                    </span>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                    {/* Arrow pointing down */}
                                    <div className={`absolute top-full -mt-[1px] border-solid border-t-outline-variant border-t-6 border-x-transparent border-x-6 border-b-0 ${
                                        idx % 7 <= 1 ? 'left-4' : idx % 7 >= 5 ? 'right-4' : 'left-1/2 -translate-x-1/2'
                                    }`} />
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>

            {/* Upcoming Deadlines Section below Calendar */}
            <div className="pt-3 border-t border-outline-variant/60">
                <div className="flex items-center justify-between mb-2.5">
                    <h5 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-[16px] text-primary">schedule</span>
                        Upcoming Deadlines
                    </h5>
                    {upcomingAssignments.length > 0 && (
                        <button
                            type="button"
                            onClick={() => navigate('/assignments')}
                            className="text-[11px] font-semibold text-primary hover:underline"
                        >
                            View all
                        </button>
                    )}
                </div>

                {upcomingAssignments.length === 0 ? (
                    <p className="text-xs text-on-surface-variant py-2">
                        Assignment deadlines are not available yet.
                    </p>
                ) : (
                    <div className="space-y-2">
                        {upcomingAssignments.map((assignment) => {
                            const urgency = getUrgencyInfo(assignment.dueDate);
                            return (
                                <div
                                    key={assignment._id}
                                    onClick={() => {
                                        navigate('/assignments', {
                                            state: { selectedId: assignment._id }
                                        });
                                    }}
                                    className="p-2.5 rounded-xl border border-outline-variant/70 hover:border-primary/50 bg-white hover:bg-surface-container-low transition-all cursor-pointer flex items-center justify-between gap-3 shadow-2xs"
                                >
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-1.5 mb-0.5">
                                            <span className="text-[10px] font-bold text-primary uppercase tracking-wide truncate">
                                                {assignment.subjectId?.name || assignment.subjectName || 'Coursework'}
                                            </span>
                                        </div>
                                        <p className="text-xs font-bold text-on-surface truncate">
                                            {assignment.title}
                                        </p>
                                    </div>
                                    {urgency && (
                                        <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border shrink-0 ${urgency.colorClass}`}>
                                            {urgency.text}
                                        </span>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
};

export default DeadlineCalendar;
