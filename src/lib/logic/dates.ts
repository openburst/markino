import { clockLabel, dateLabel, localDateOf, monthName, partsOf, yearDateLabel, type LocalDate } from './time';

/* How the app writes a day. */

/**
 * When something was made: "Created today, 2:07 PM", "Created yesterday, 9:15 AM", "Created Thu 5 Nov, 2:07 PM" this
 * year, "Created 5 Nov 2025, 2:07 PM" before.
 */
export function createdLabel(at: string, today: LocalDate): string | null {
	const d = new Date(at);
	if (Number.isNaN(d.getTime())) return null;
	const day = localDateOf(d);
	const dayPart =
		day === today
			? 'today'
			: day === today - 1
				? 'yesterday'
				: partsOf(day).year === partsOf(today).year
					? dateLabel(day)
					: yearDateLabel(day);
	return `Created ${dayPart}, ${clockLabel(d.getHours() * 60 + d.getMinutes())}`;
}

/** When a note of a list was last written: "Today", "Yesterday", "3 days ago", "28 Oct", "28 Oct 2025". */
export function noteDateLabel(day: LocalDate, today: LocalDate): string {
	const age = today - day;
	if (age === 0) return 'Today';
	if (age === 1) return 'Yesterday';
	if (age >= 2 && age <= 6) return `${age} days ago`;
	const { year, month, dayOfMonth } = partsOf(day);
	return year === partsOf(today).year ? `${dayOfMonth} ${monthName(month)}` : yearDateLabel(day);
}

/** "Edited 2 min ago", "Edited yesterday": how long ago [at] (epoch ms) was, for a note's footer. */
export function editedLabel(at: number | null, nowMs: number, today: LocalDate): string | null {
	if (at == null) return null;
	const minutes = Math.floor((nowMs - at) / 60000);
	if (minutes < 1) return 'Edited just now';
	if (minutes < 60) return `Edited ${minutes} min ago`;
	const day = localDateOf(new Date(at));
	if (day === today) return `Edited ${Math.floor(minutes / 60)} h ago`;
	if (day === today - 1) return 'Edited yesterday';
	return `Edited ${partsOf(day).year === partsOf(today).year ? dateLabel(day) : yearDateLabel(day)}`;
}
