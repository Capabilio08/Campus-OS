export interface Year { id: string; label: string }
export interface Program { id: string; code: string; name: string }
export const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
export const COURSE_TYPES = ['core', 'elective', 'lab', 'project', 'audit'] as const;

/** Accent colour per degree level, so each kind of programme is recognisable at a glance. */
export const LEVEL_HUE: Record<string, string> = { diploma: '#f5a524', undergraduate: '#5b6dff', postgraduate: '#19b394', doctoral: '#e0457b', certificate: '#8a6cff' };
export const hueOf = (level: string) => LEVEL_HUE[level] ?? '#5b6dff';
