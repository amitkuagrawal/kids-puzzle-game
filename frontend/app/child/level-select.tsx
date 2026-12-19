import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Dimensions,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getLevelProgress, LevelProgress } from '../../utils/localStorage';
import { getUserProfile, getGroup, leaveGroup } from '../../services/firebase-service';
import { Colors, Fonts, Shadows } from '../../constants/theme';
import Pip from '../../components/Pip';
import CoinChip from '../../components/CoinChip';
import LevelRing from '../../components/LevelRing';
import { coinsFromProgress, levelFill } from '../../utils/rewards';

const { width } = Dimensions.get('window');
const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

interface Puzzle {
  id: string;
  name: string;
  image_base64: string;
  created_at: string;
}

interface LevelData {
  level: number;
  name: string;
  icon: string;
  color: string;
  gridSize: string;
  pieces: number;
  difficulty: string;
  description: string;
}

const LEVELS: LevelData[] = [
  {
    level: 1,
    name: 'Level 1',
    icon: '⭐',
    color: Colors.green500,
    gridSize: '2×2',
    pieces: 4,
    difficulty: 'baby_easy',
    description: '5 Puzzles to Complete',
  },
  {
    level: 2,
    name: 'Level 2',
    icon: '🌟',
    color: Colors.blue500,
    gridSize: '3×3',
    pieces: 9,
    difficulty: 'easy',
    description: '5 Puzzles to Complete',
  },
  {
    level: 3,
    name: 'Level 3',
    icon: '✨',
    color: Colors.orange500,
    gridSize: '3×4',
    pieces: 12,
    difficulty: 'medium',
    description: '5 Puzzles to Complete',
  },
  {
    level: 4,
    name: 'Level 4',
    icon: '💫',
    color: Colors.purple500,
    gridSize: '4×4',
    pieces: 16,
    difficulty: 'hard',
    description: '5 Puzzles to Complete',
  },
  {
    level: 5,
    name: 'Level 5',
    icon: '🏆',
    color: Colors.red500,
    gridSize: '4×5',
    pieces: 20,
    difficulty: 'expert',
    description: '5 Puzzles to Complete',
  },
];

export default function LevelSelect() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const { categoryName } = params;

  const [progress, setProgress] = useState<LevelProgress | null>(null);
  const [loading, setLoading] = useState(true);
  const [levelPuzzles, setLevelPuzzles] = useState<{ [key: number]: Puzzle[] }>({});
  const [checkingProfile, setCheckingProfile] = useState(true);
  const [userProfile, setUserProfile] = useState<any>(null);
  const [userGroup, setUserGroup] = useState<any>(null);
  const [showWelcomeBack, setShowWelcomeBack] = useState(false);

  useEffect(() => {
    checkUserProfile();
  }, []);

  const checkUserProfile = async () => {
    try {
      const profile = await getUserProfile();
      if (!profile) {
        // No profile, redirect to welcome
        router.replace('/child/welcome');
        return;
      }

      setUserProfile(profile);

      // Check if user is in a group
      if (profile.groupId) {
        const group = await getGroup(profile.groupId, { allowCached: true }).catch(() => null);
        if (group) {
          setUserGroup(group);
          setShowWelcomeBack(true);
          setCheckingProfile(false);
          setLoading(false); // Must set loading to false to show welcome screen
          return;
        }
      }

      setCheckingProfile(false);
      loadProgressAndPuzzles();
    } catch {
      setCheckingProfile(false);
      loadProgressAndPuzzles();
    }
  };

  const handleContinueWithGroup = () => {
    setShowWelcomeBack(false);
    loadProgressAndPuzzles();
  };

  const handlePlayIndividually = async () => {
    // Leave the group and play alone
    await leaveGroup();
    setUserGroup(null);
    setShowWelcomeBack(false);
    loadProgressAndPuzzles();
  };

  const loadProgressAndPuzzles = async () => {
    try {
      setLoading(true);

      // Load progress
      const levelProgress = await getLevelProgress();
      setProgress(levelProgress);

      // Try to load puzzles from backend with timeout
      let allPuzzles: Puzzle[] = [];

      try {
        // Create fetch with timeout
        if (!BACKEND_URL) throw new Error('offline');
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000); // 5 second timeout

        const response = await fetch(`${BACKEND_URL}/api/puzzles/preloaded`, {
          signal: controller.signal,
        });
        const categories = await response.json();
        clearTimeout(timeoutId);

        // Get all puzzles from all categories (excluding Uncategorized)
        categories.forEach((cat: any) => {
          if (cat.category !== 'Uncategorized' && cat.puzzles) {
            allPuzzles.push(...cat.puzzles);
          }
        });
      } catch {
        // Backend not configured, offline or timed out: fall back to placeholders quietly

        // Create 25 placeholder puzzles (5 per level)
        for (let i = 1; i <= 25; i++) {
          allPuzzles.push({
            id: `placeholder-${i}`,
            name: `Puzzle ${i}`,
            image_base64: '', // Empty - will be handled by puzzle selection screen
            created_at: new Date().toISOString(),
          });
        }
      }

      // Distribute puzzles across 5 levels (5 puzzles per level)
      const puzzlesPerLevel: { [key: number]: Puzzle[] } = {
        1: [],
        2: [],
        3: [],
        4: [],
        5: [],
      };

      // Ensure we have enough puzzles
      const totalNeeded = 25; // 5 levels × 5 puzzles
      if (allPuzzles.length === 0) {
        // Backend answered but had no puzzles: repeating an empty list would
        // loop forever and leave the spinner up, so use placeholders instead.
        for (let i = 1; i <= totalNeeded; i++) {
          allPuzzles.push({
            id: `placeholder-${i}`,
            name: `Puzzle ${i}`,
            image_base64: '',
            created_at: new Date().toISOString(),
          });
        }
      }
      while (allPuzzles.length < totalNeeded) {
        // Not enough unique puzzles: repeat some
        allPuzzles.push(...allPuzzles.slice(0, totalNeeded - allPuzzles.length));
      }

      // Assign 5 puzzles to each level
      for (let level = 1; level <= 5; level++) {
        const startIndex = (level - 1) * 5;
        puzzlesPerLevel[level] = allPuzzles.slice(startIndex, startIndex + 5);
      }

      setLevelPuzzles(puzzlesPerLevel);
    } catch {
      Alert.alert('Error', 'Could not load level data. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const selectLevel = (level: number) => {
    if (!progress) return;

    // Check if level is unlocked
    if (level > progress.currentLevel) {
      Alert.alert(
        '🔒 Level Locked',
        `Complete all 5 puzzles in ${LEVELS[level - 2].name} to unlock this level!`,
        [{ text: 'OK' }]
      );
      return;
    }

    // Navigate to puzzle selection for this level
    const puzzles = levelPuzzles[level] || [];
    if (puzzles.length === 0) {
      Alert.alert('Oops!', 'No puzzles available for this level.');
      return;
    }

    router.push({
      pathname: '/child/puzzle-list',
      params: {
        level: level.toString(),
        levelName: LEVELS[level - 1].name,
        difficulty: LEVELS[level - 1].difficulty,
        pieces: LEVELS[level - 1].pieces.toString(),
        puzzles: JSON.stringify(puzzles),
      },
    });
  };

  const getLevelStatus = (level: number): string => {
    if (!progress) return '';

    if (level > progress.currentLevel) {
      return '🔒 Locked';
    }

    const completions = progress.levelCompletions[level] || 0;
    if (completions === 5) {
      return '✅ Completed!';
    }

    return `${completions}/5 Completed`;
  };

  const isLevelUnlocked = (level: number): boolean => {
    return progress ? level <= progress.currentLevel : false;
  };

  if (checkingProfile || loading) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.loadingContainer}>
          <Pip size={100} mood="happy" />
          <ActivityIndicator size="large" color={Colors.green500} style={{ marginTop: 16 }} />
          <Text style={styles.loadingText}>{checkingProfile ? 'Getting ready...' : 'Loading levels...'}</Text>
        </View>
      </SafeAreaView>
    );
  }

  // Show welcome back screen if user is in a group
  if (showWelcomeBack && userProfile && userGroup) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.welcomeBackContainer}>
          <Pip size={110} mood="party" hat="party" />
          <Text style={styles.welcomeBackTitle}>Welcome back, {userProfile.displayName}!</Text>
          
          <View style={styles.groupInfoCard}>
            <Ionicons name="people" size={40} color={Colors.blue500} />
            <Text style={styles.groupInfoTitle}>You're in a group!</Text>
            <Text style={styles.groupInfoName}>{userGroup.groupName}</Text>
            <Text style={styles.groupInfoCode}>Code: {userGroup.groupId}</Text>
          </View>
          
          <TouchableOpacity style={styles.continueGroupButton} onPress={handleContinueWithGroup}>
            <Ionicons name="trophy" size={24} color={Colors.paper} />
            <Text style={styles.continueGroupText}>Continue with Group</Text>
          </TouchableOpacity>
          
          <TouchableOpacity style={styles.playAloneButton} onPress={handlePlayIndividually}>
            <Ionicons name="person" size={20} color={Colors.ink2} />
            <Text style={styles.playAloneText}>Play Individually (Leave Group)</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={32} color={Colors.paper} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Choose a Level!</Text>
        <TouchableOpacity
          onPress={() => router.push('/child/leaderboard')}
          style={styles.leaderboardButton}
        >
          <Ionicons name="trophy" size={28} color={Colors.paper} />
        </TouchableOpacity>
      </View>

      {/* Progress chips */}
      {progress && (
        <View style={styles.chipsRow}>
          <LevelRing level={progress.currentLevel} fill={levelFill(progress)} size={46} />
          <CoinChip value={coinsFromProgress(progress)} />
        </View>
      )}

      {/* Level Selection */}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.levelsContainer}>
          {LEVELS.map((levelData) => {
            const unlocked = isLevelUnlocked(levelData.level);
            const status = getLevelStatus(levelData.level);

            return (
              <TouchableOpacity
                key={levelData.level}
                style={[
                  styles.levelCard,
                  { borderColor: levelData.color },
                  !unlocked && styles.levelCardLocked,
                ]}
                onPress={() => selectLevel(levelData.level)}
                activeOpacity={unlocked ? 0.7 : 1}
                disabled={!unlocked}
              >
                <View style={[styles.levelIconContainer, { backgroundColor: levelData.color }]}>
                  <Text style={styles.levelIcon}>{levelData.icon}</Text>
                  {!unlocked && (
                    <View style={styles.lockOverlay}>
                      <Ionicons name="lock-closed" size={40} color={Colors.paper} />
                    </View>
                  )}
                </View>

                <View style={styles.levelInfo}>
                  <Text style={[styles.levelName, !unlocked && styles.textLocked]}>
                    {levelData.name}
                  </Text>
                  <Text style={[styles.levelDescription, !unlocked && styles.textLocked]}>
                    {levelData.description}
                  </Text>
                  <View style={styles.levelDetails}>
                    <View style={styles.detailItem}>
                      <Ionicons
                        name="grid"
                        size={18}
                        color={unlocked ? levelData.color : Colors.ink3}
                      />
                      <Text style={[styles.detailText, !unlocked && styles.textLocked]}>
                        {levelData.gridSize} Grid
                      </Text>
                    </View>
                    <View style={styles.detailItem}>
                      <Ionicons
                        name="extension-puzzle"
                        size={18}
                        color={unlocked ? levelData.color : Colors.ink3}
                      />
                      <Text style={[styles.detailText, !unlocked && styles.textLocked]}>
                        {levelData.pieces} Pieces
                      </Text>
                    </View>
                  </View>
                  <View style={[styles.statusBadge, { backgroundColor: levelData.color }]}>
                    <Text style={styles.statusText}>{status}</Text>
                  </View>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Bottom padding */}
        <View style={{ height: 30 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.blue50,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.blue500,
    paddingVertical: 20,
    paddingHorizontal: 20,
    ...Shadows.s3,
  },
  backButton: {
    padding: 5,
  },
  leaderboardButton: {
    padding: 5,
  },
  headerTitle: {
    fontSize: 28,
    fontFamily: Fonts.heading,
    color: Colors.paper,
  },
  placeholder: {
    width: 42,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    fontSize: 20,
    color: Colors.green500,
    marginTop: 20,
    fontFamily: Fonts.body,
  },
  chipsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingVertical: 20,
  },
  levelsContainer: {
    paddingHorizontal: 20,
    gap: 15,
  },
  levelCard: {
    flexDirection: 'row',
    backgroundColor: Colors.paper,
    borderRadius: 20,
    padding: 15,
    borderWidth: 3,
    ...Shadows.s2,
  },
  levelCardLocked: {
    opacity: 0.6,
  },
  levelIconContainer: {
    width: 100,
    height: 100,
    borderRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  levelIcon: {
    fontSize: 50,
    fontFamily: Fonts.body,
  },
  lockOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    borderRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
  },
  levelInfo: {
    flex: 1,
    marginLeft: 15,
    justifyContent: 'space-between',
  },
  levelName: {
    fontSize: 24,
    fontFamily: Fonts.heading,
    color: Colors.ink,
  },
  levelDescription: {
    fontSize: 14,
    fontFamily: Fonts.body,
    color: Colors.ink2,
    marginTop: 2,
  },
  levelDetails: {
    flexDirection: 'row',
    gap: 15,
    marginTop: 5,
  },
  detailItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  detailText: {
    fontSize: 13,
    color: Colors.ink2,
    fontFamily: Fonts.body,
  },
  textLocked: {
    color: Colors.ink3,
  },
  statusBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    marginTop: 8,
  },
  statusText: {
    fontSize: 12,
    fontFamily: Fonts.heading,
    color: Colors.paper,
  },
  // Welcome back styles
  welcomeBackContainer: {
    flex: 1,
    padding: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  welcomeBackTitle: {
    fontSize: 26,
    fontFamily: Fonts.heading,
    color: Colors.ink,
    marginBottom: 20,
    textAlign: 'center',
  },
  groupInfoCard: {
    backgroundColor: Colors.paper,
    borderRadius: 20,
    padding: 25,
    alignItems: 'center',
    marginBottom: 25,
    width: '100%',
    ...Shadows.s1,
  },
  groupInfoTitle: {
    fontSize: 18,
    fontFamily: Fonts.body,
    color: Colors.blue500,
    marginTop: 10,
  },
  groupInfoName: {
    fontSize: 22,
    fontFamily: Fonts.heading,
    color: Colors.ink,
    marginTop: 5,
  },
  groupInfoCode: {
    fontSize: 14,
    fontFamily: Fonts.body,
    color: Colors.ink2,
    marginTop: 5,
  },
  continueGroupButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: Colors.green500,
    borderRadius: 15,
    padding: 16,
    width: '100%',
    marginBottom: 12,
  },
  continueGroupText: {
    fontSize: 18,
    fontFamily: Fonts.heading,
    color: Colors.paper,
  },
  playAloneButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.slate,
    borderRadius: 12,
    padding: 14,
    width: '100%',
  },
  playAloneText: {
    fontSize: 14,
    fontFamily: Fonts.body,
    color: Colors.ink2,
  },
});
