import AsyncStorage from '@react-native-async-storage/async-storage';

// ==================== INTERFACES ====================

export interface UserProfile {
  userId: string;
  displayName: string; // First name only
  currentLevel: number;
  totalPuzzlesCompleted: number;
  levelCompletions: { [key: number]: number }; // Puzzles completed per level
  currentStreak: number; // Days played in a row
  longestStreak: number;
  lastPlayedDate: string; // ISO date string
  achievements: string[]; // Achievement IDs
  groupId: string | null; // Group code they belong to
  createdAt: string;
  updatedAt: string;
}

export interface Group {
  groupId: string; // 6-character uppercase code
  groupName: string;
  createdBy: string; // Parent's identifier
  parentEmail: string;
  createdAt: string;
  memberCount: number;
  isActive: boolean;
}

export interface LeaderboardEntry {
  userId: string;
  displayName: string;
  currentLevel: number;
  totalPuzzlesCompleted: number;
  levelCompletionPercentage: number; // 0-100
  currentStreak: number;
  achievements: string[];
  lastPlayedDate: string;
  rank: number;
}

// ==================== CONSTANTS ====================

const USER_ID_KEY = '@user_id';
const USER_PROFILE_KEY = '@user_profile';
const GROUPS_KEY = '@groups';

// Achievement definitions
export const ACHIEVEMENTS = {
  FIRST_PUZZLE: { id: 'first_puzzle', name: 'First Puzzle!', icon: '🎉' },
  LEVEL_1_COMPLETE: { id: 'level_1_complete', name: 'Level 1 Master', icon: '⭐' },
  LEVEL_2_COMPLETE: { id: 'level_2_complete', name: 'Level 2 Master', icon: '🌟' },
  LEVEL_3_COMPLETE: { id: 'level_3_complete', name: 'Level 3 Master', icon: '✨' },
  LEVEL_4_COMPLETE: { id: 'level_4_complete', name: 'Level 4 Master', icon: '💫' },
  LEVEL_5_COMPLETE: { id: 'level_5_complete', name: 'Level 5 Master', icon: '🏆' },
  STREAK_3: { id: 'streak_3', name: '3 Day Streak', icon: '🔥' },
  STREAK_7: { id: 'streak_7', name: '7 Day Streak', icon: '🔥🔥' },
  STREAK_30: { id: 'streak_30', name: '30 Day Streak', icon: '🔥🔥🔥' },
  SPEED_DEMON: { id: 'speed_demon', name: 'Speed Demon', icon: '⚡' },
  PUZZLE_MASTER: { id: 'puzzle_master', name: 'Puzzle Master', icon: '👑' },
};

// ==================== HELPER FUNCTIONS ====================

const getAllGroups = async (): Promise<{ [key: string]: Group }> => {
  try {
    const groupsJson = await AsyncStorage.getItem(GROUPS_KEY);
    return groupsJson ? JSON.parse(groupsJson) : {};
  } catch (error) {
    console.error('Error getting groups:', error);
    return {};
  }
};

const saveAllGroups = async (groups: { [key: string]: Group }): Promise<void> => {
  try {
    await AsyncStorage.setItem(GROUPS_KEY, JSON.stringify(groups));
  } catch (error) {
    console.error('Error saving groups:', error);
  }
};

// ==================== USER MANAGEMENT ====================

/**
 * Generate or retrieve user ID
 */
export const getUserId = async (): Promise<string> => {
  try {
    let userId = await AsyncStorage.getItem(USER_ID_KEY);
    if (!userId) {
      userId = `user_${Date.now()}_${Math.random().toString(36).substring(7)}`;
      await AsyncStorage.setItem(USER_ID_KEY, userId);
    }
    return userId;
  } catch (error) {
    console.error('Error getting user ID:', error);
    return `user_${Date.now()}_${Math.random().toString(36).substring(7)}`;
  }
};

/**
 * Create a new user profile
 */
export const createUserProfile = async (displayName: string): Promise<UserProfile> => {
  try {
    const userId = await getUserId();
    const now = new Date().toISOString();

    const userProfile: UserProfile = {
      userId,
      displayName,
      currentLevel: 1,
      totalPuzzlesCompleted: 0,
      levelCompletions: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      currentStreak: 1,
      longestStreak: 1,
      lastPlayedDate: now,
      achievements: [],
      groupId: null,
      createdAt: now,
      updatedAt: now,
    };

    // Save to local storage
    await AsyncStorage.setItem(USER_PROFILE_KEY, JSON.stringify(userProfile));

    return userProfile;
  } catch (error) {
    console.error('Error creating user profile:', error);
    throw error;
  }
};

/**
 * Get user profile
 */
export const getUserProfile = async (): Promise<UserProfile | null> => {
  try {
    const profileJson = await AsyncStorage.getItem(USER_PROFILE_KEY);
    return profileJson ? JSON.parse(profileJson) : null;
  } catch (error) {
    console.error('Error getting user profile:', error);
    return null;
  }
};

/**
 * Update user profile
 */
export const updateUserProfile = async (updates: Partial<UserProfile>): Promise<void> => {
  try {
    const currentProfile = await getUserProfile();
    if (!currentProfile) return;

    const updatedProfile = {
      ...currentProfile,
      ...updates,
      updatedAt: new Date().toISOString(),
    };

    // Save to local storage
    await AsyncStorage.setItem(USER_PROFILE_KEY, JSON.stringify(updatedProfile));
  } catch (error) {
    console.error('Error updating user profile:', error);
    throw error;
  }
};

/**
 * Update streak and last played date
 */
export const updateStreak = async (): Promise<number> => {
  try {
    const profile = await getUserProfile();
    if (!profile) return 1;

    const today = new Date().toISOString().split('T')[0];
    const lastPlayed = profile.lastPlayedDate.split('T')[0];

    let newStreak = profile.currentStreak;

    // Calculate days difference
    const daysDiff = Math.floor(
      (new Date(today).getTime() - new Date(lastPlayed).getTime()) / (1000 * 60 * 60 * 24)
    );

    if (daysDiff === 0) {
      // Same day, no change
      return newStreak;
    } else if (daysDiff === 1) {
      // Consecutive day
      newStreak = profile.currentStreak + 1;
    } else {
      // Streak broken
      newStreak = 1;
    }

    const longestStreak = Math.max(newStreak, profile.longestStreak);
    const newAchievements = [...profile.achievements];

    // Award streak achievements
    if (newStreak >= 3 && !newAchievements.includes('streak_3')) {
      newAchievements.push('streak_3');
    }
    if (newStreak >= 7 && !newAchievements.includes('streak_7')) {
      newAchievements.push('streak_7');
    }
    if (newStreak >= 30 && !newAchievements.includes('streak_30')) {
      newAchievements.push('streak_30');
    }

    await updateUserProfile({
      currentStreak: newStreak,
      longestStreak,
      lastPlayedDate: new Date().toISOString(),
      achievements: newAchievements,
    });

    return newStreak;
  } catch (error) {
    console.error('Error updating streak:', error);
    return 1;
  }
};

/**
 * Record puzzle completion
 */
export const recordPuzzleCompletion = async (level: number): Promise<{
  levelUnlocked: boolean;
  newAchievements: string[];
}> => {
  try {
    const profile = await getUserProfile();
    if (!profile) {
      throw new Error('User profile not found');
    }

    // Update streak
    await updateStreak();

    // Update level completions
    const levelCompletions = { ...profile.levelCompletions };
    if (!levelCompletions[level]) {
      levelCompletions[level] = 0;
    }
    if (levelCompletions[level] < 5) {
      levelCompletions[level]++;
    }

    // Update total puzzles
    const totalPuzzlesCompleted = profile.totalPuzzlesCompleted + 1;

    // Check for level unlock
    let currentLevel = profile.currentLevel;
    let levelUnlocked = false;
    if (levelCompletions[level] === 5 && level < 5 && currentLevel === level) {
      currentLevel = level + 1;
      levelUnlocked = true;
    }

    // Check for achievements
    const newAchievements = [...profile.achievements];

    // First puzzle achievement
    if (totalPuzzlesCompleted === 1 && !newAchievements.includes('first_puzzle')) {
      newAchievements.push('first_puzzle');
    }

    // Level completion achievements
    if (levelCompletions[level] === 5) {
      const achievementId = `level_${level}_complete`;
      if (!newAchievements.includes(achievementId)) {
        newAchievements.push(achievementId);
      }
    }

    // Puzzle Master (complete all 5 levels)
    if (currentLevel > 5 && !newAchievements.includes('puzzle_master')) {
      newAchievements.push('puzzle_master');
    }

    // Update profile
    await updateUserProfile({
      currentLevel,
      totalPuzzlesCompleted,
      levelCompletions,
      achievements: newAchievements,
    });

    // Let friends in the group see the new progress (no-op when playing alone)
    syncProfileToServer();

    return {
      levelUnlocked,
      newAchievements: newAchievements.filter((a) => !profile.achievements.includes(a)),
    };
  } catch (error) {
    console.error('Error recording puzzle completion:', error);
    return { levelUnlocked: false, newAchievements: [] };
  }
};

// ==================== GROUP MANAGEMENT ====================
// Groups and the group leaderboard live on our backend (FastAPI + MongoDB), so
// a code a parent makes on one phone works on every child's phone. The child's
// own profile stays on the device; its stats are copied to the server only
// while the child is in a group. A cached copy of the group is kept so the
// "welcome back" screen still works offline.

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;
const REQUEST_TIMEOUT_MS = 8000;

/** Thrown when the server can't be reached (offline, timeout, 5xx). */
export class GroupNetworkError extends Error {
  constructor(message = 'Could not reach the server') {
    super(message);
    this.name = 'GroupNetworkError';
  }
}

const api = async (path: string, init: RequestInit = {}): Promise<Response> => {
  if (!BACKEND_URL) throw new GroupNetworkError('Backend URL is not configured');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${BACKEND_URL}/api${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
      signal: controller.signal,
    });
    if (res.status >= 500) throw new GroupNetworkError(`Server error ${res.status}`);
    return res;
  } catch (error) {
    if (error instanceof GroupNetworkError) throw error;
    throw new GroupNetworkError();
  } finally {
    clearTimeout(timer);
  }
};

const cacheGroup = async (group: Group): Promise<void> => {
  const groups = await getAllGroups();
  groups[group.groupId] = group;
  await saveAllGroups(groups);
};

const toServerStats = (p: UserProfile) => ({
  userId: p.userId,
  displayName: p.displayName,
  currentLevel: p.currentLevel,
  totalPuzzlesCompleted: p.totalPuzzlesCompleted,
  levelCompletions: Object.fromEntries(
    Object.entries(p.levelCompletions || {}).map(([k, v]) => [String(k), v])
  ),
  currentStreak: p.currentStreak,
  achievements: p.achievements,
  lastPlayedDate: p.lastPlayedDate,
});

const fromServerGroup = (g: any, parentEmail = ''): Group => ({
  groupId: g.groupId,
  groupName: g.groupName,
  createdBy: parentEmail,
  parentEmail,
  createdAt: g.createdAt,
  memberCount: g.memberCount ?? 0,
  isActive: g.isActive ?? true,
});

/**
 * Copy the child's stats to the server so friends see them on the
 * leaderboard. Does nothing when the child plays alone. Never throws.
 */
export const syncProfileToServer = async (profile?: UserProfile | null): Promise<void> => {
  try {
    const p = profile ?? (await getUserProfile());
    if (!p || !p.groupId) return;
    await api(`/players/${encodeURIComponent(p.userId)}`, {
      method: 'PUT',
      body: JSON.stringify(toServerStats(p)),
    });
  } catch (error) {
    console.log('Leaderboard sync skipped:', (error as Error).message);
  }
};

/**
 * Create a new group (by parent). Throws GroupNetworkError when offline.
 */
export const createGroup = async (groupName: string, parentEmail: string): Promise<Group> => {
  const res = await api('/groups', {
    method: 'POST',
    body: JSON.stringify({ groupName, parentEmail }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.detail || `Could not create group (${res.status})`);
  }
  const group = fromServerGroup(await res.json(), parentEmail);
  await cacheGroup(group);
  return group;
};

/**
 * Join a group. Returns false when the code doesn't exist.
 * Throws GroupNetworkError when offline.
 */
export const joinGroup = async (groupCode: string): Promise<boolean> => {
  const code = groupCode.toUpperCase().trim();
  const profile = await getUserProfile();
  if (!profile) throw new Error('User profile not found');

  const res = await api(`/groups/${encodeURIComponent(code)}/join`, {
    method: 'POST',
    body: JSON.stringify(toServerStats(profile)),
  });
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`Could not join group (${res.status})`);

  await cacheGroup(fromServerGroup(await res.json()));
  await updateUserProfile({ groupId: code });
  return true;
};

/**
 * Leave a group. Leaves on the device right away; tells the server when it can.
 */
export const leaveGroup = async (): Promise<void> => {
  const profile = await getUserProfile();
  if (!profile || !profile.groupId) return;
  await updateUserProfile({ groupId: null });
  try {
    await api(`/players/${encodeURIComponent(profile.userId)}/leave`, { method: 'POST' });
  } catch (error) {
    console.log('Leave group not sent to server:', (error as Error).message);
  }
};

/**
 * Get group details. Returns null when the code doesn't exist.
 * When offline: returns the cached copy if `allowCached` is set, else throws
 * GroupNetworkError.
 */
export const getGroup = async (
  groupCode: string,
  options: { allowCached?: boolean } = {}
): Promise<Group | null> => {
  const code = groupCode.toUpperCase().trim();
  try {
    const res = await api(`/groups/${encodeURIComponent(code)}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new GroupNetworkError(`Server error ${res.status}`);
    const cached = (await getAllGroups())[code];
    const group = fromServerGroup(await res.json(), cached?.parentEmail || '');
    await cacheGroup(group);
    return group;
  } catch (error) {
    if (options.allowCached && error instanceof GroupNetworkError) {
      return (await getAllGroups())[code] || null;
    }
    throw error;
  }
};

// ==================== LEADERBOARD ====================

/**
 * Get leaderboard for a group from the server.
 * Throws GroupNetworkError when offline.
 */
export const getGroupLeaderboard = async (groupCode: string): Promise<LeaderboardEntry[]> => {
  const code = groupCode.toUpperCase().trim();
  // Make sure our own latest stats are on the board first.
  await syncProfileToServer();
  const res = await api(`/groups/${encodeURIComponent(code)}/leaderboard`);
  if (res.status === 404) return [];
  if (!res.ok) throw new GroupNetworkError(`Server error ${res.status}`);
  return (await res.json()) as LeaderboardEntry[];
};

/**
 * Get user's rank in group (0 when not in a group or offline).
 */
export const getUserRank = async (): Promise<number> => {
  try {
    const profile = await getUserProfile();
    if (!profile || !profile.groupId) return 0;
    const leaderboard = await getGroupLeaderboard(profile.groupId);
    const userEntry = leaderboard.find((entry) => entry.userId === profile.userId);
    return userEntry ? userEntry.rank : 0;
  } catch {
    return 0;
  }
};
