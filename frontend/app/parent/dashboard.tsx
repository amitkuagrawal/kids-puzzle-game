import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
  Share,
  Dimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { createGroup, Group, GroupNetworkError } from '../../services/firebase-service';
import { Colors, Fonts, Shadows } from '../../constants/theme';

const { height } = Dimensions.get('window');

export default function ParentDashboard() {
  const router = useRouter();
  const [groupName, setGroupName] = useState('');
  const [parentEmail, setParentEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [createdGroup, setCreatedGroup] = useState<Group | null>(null);

  const handleCreateGroup = async () => {
    if (!groupName.trim()) {
      Alert.alert('Missing Info', 'Please enter a group name.');
      return;
    }

    if (!parentEmail.trim() || !parentEmail.includes('@')) {
      Alert.alert('Invalid Email', 'Please enter a valid email.');
      return;
    }

    setLoading(true);

    try {
      const group = await createGroup(groupName.trim(), parentEmail.trim());
      setCreatedGroup(group);
    } catch (error) {
      console.error('Error creating group:', error);
      if (error instanceof GroupNetworkError) {
        Alert.alert('No Internet', 'Creating a group needs the internet. Please try again when you are online.');
      } else {
        Alert.alert('Error', 'Could not create group.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleShareCode = async () => {
    if (!createdGroup) return;

    try {
      await Share.share({
        message: `Join "${createdGroup.groupName}"! Code: ${createdGroup.groupId}`,
      });
    } catch (error) {
      console.error('Error sharing:', error);
    }
  };

  const handleCreateAnother = () => {
    setCreatedGroup(null);
    setGroupName('');
    setParentEmail('');
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={28} color={Colors.paper} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Parent Dashboard</Text>
        <View style={styles.placeholder} />
      </View>

      <View style={styles.content}>
        {!createdGroup ? (
          // Create Group Form
          <>
            {/* Title */}
            <View style={styles.titleSection}>
              <Ionicons name="people-circle" size={50} color={Colors.purple800} />
              <Text style={styles.title}>Create a Group</Text>
              <Text style={styles.subtitle}>Get a code to share with kids</Text>
            </View>

            {/* Form */}
            <View style={styles.formCard}>
              <View style={styles.inputRow}>
                <Text style={styles.label}>Group Name</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g., Smith Family"
                  value={groupName}
                  onChangeText={setGroupName}
                  maxLength={30}
                />
              </View>

              <View style={styles.inputRow}>
                <Text style={styles.label}>Your Email</Text>
                <TextInput
                  style={styles.input}
                  placeholder="parent@example.com"
                  value={parentEmail}
                  onChangeText={setParentEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              </View>

              <TouchableOpacity
                style={[styles.createButton, loading && styles.buttonDisabled]}
                onPress={handleCreateGroup}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color={Colors.paper} />
                ) : (
                  <>
                    <Ionicons name="add-circle" size={22} color={Colors.paper} />
                    <Text style={styles.buttonText}>Create Group</Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </>
        ) : (
          // Group Created - Show Code
          <>
            <View style={styles.successSection}>
              <Ionicons name="checkmark-circle" size={50} color={Colors.green500} />
              <Text style={styles.successTitle}>Group Created!</Text>
            </View>

            {/* Code Display */}
            <View style={styles.codeCard}>
              <Text style={styles.codeLabel}>Your Group Code</Text>
              <Text style={styles.codeText}>{createdGroup.groupId}</Text>
              <Text style={styles.groupNameText}>{createdGroup.groupName}</Text>
            </View>

            {/* Action Buttons */}
            <View style={styles.actionsRow}>
              <TouchableOpacity style={styles.shareButton} onPress={handleShareCode}>
                <Ionicons name="share-social" size={20} color={Colors.paper} />
                <Text style={styles.shareButtonText}>Share</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.newButton} onPress={handleCreateAnother}>
                <Ionicons name="add" size={20} color={Colors.purple800} />
                <Text style={styles.newButtonText}>New</Text>
              </TouchableOpacity>
            </View>

            {/* Go Home Button */}
            <TouchableOpacity style={styles.homeButton} onPress={() => router.replace('/')}>
              <Ionicons name="home" size={22} color={Colors.paper} />
              <Text style={styles.homeButtonText}>Go Home</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.purple50,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.purple800,
    paddingVertical: 12,
    paddingHorizontal: 15,
  },
  backButton: {
    padding: 5,
  },
  headerTitle: {
    fontSize: 20,
    fontFamily: Fonts.heading,
    color: Colors.paper,
  },
  placeholder: {
    width: 38,
  },
  content: {
    flex: 1,
    padding: 20,
    justifyContent: 'center',
  },
  titleSection: {
    alignItems: 'center',
    marginBottom: 20,
  },
  title: {
    fontSize: 26,
    fontFamily: Fonts.heading,
    color: Colors.purple800,
    marginTop: 10,
  },
  subtitle: {
    fontSize: 14,
    fontFamily: Fonts.body,
    color: Colors.ink2,
    marginTop: 5,
  },
  formCard: {
    backgroundColor: Colors.paper,
    borderRadius: 20,
    padding: 20,
    ...Shadows.s1,
  },
  inputRow: {
    marginBottom: 15,
  },
  label: {
    fontSize: 14,
    fontFamily: Fonts.body,
    color: Colors.ink,
    marginBottom: 6,
  },
  input: {
    backgroundColor: Colors.slate,
    borderRadius: 10,
    padding: 12,
    fontSize: 16,
    fontFamily: Fonts.body,
    borderWidth: 1,
    borderColor: Colors.line,
  },
  createButton: {
    backgroundColor: Colors.purple800,
    borderRadius: 12,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 5,
  },
  buttonDisabled: {
    backgroundColor: Colors.purple300,
  },
  buttonText: {
    fontSize: 16,
    fontFamily: Fonts.heading,
    color: Colors.paper,
  },
  successSection: {
    alignItems: 'center',
    marginBottom: 15,
  },
  successTitle: {
    fontSize: 24,
    fontFamily: Fonts.heading,
    color: Colors.green500,
    marginTop: 8,
  },
  codeCard: {
    backgroundColor: Colors.paper,
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
    marginBottom: 15,
    ...Shadows.s1,
  },
  codeLabel: {
    fontSize: 14,
    fontFamily: Fonts.body,
    color: Colors.ink2,
  },
  codeText: {
    fontSize: 36,
    fontFamily: Fonts.heading,
    color: Colors.purple800,
    letterSpacing: 4,
    marginVertical: 8,
  },
  groupNameText: {
    fontSize: 16,
    fontFamily: Fonts.body,
    color: Colors.ink,
  },
  dateText: {
    fontSize: 12,
    fontFamily: Fonts.body,
    color: Colors.ink3,
    marginTop: 5,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 15,
  },
  shareButton: {
    flex: 1,
    backgroundColor: Colors.green500,
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  shareButtonText: {
    fontSize: 15,
    fontFamily: Fonts.heading,
    color: Colors.paper,
  },
  newButton: {
    flex: 1,
    backgroundColor: Colors.paper,
    borderRadius: 12,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 2,
    borderColor: Colors.purple800,
  },
  newButtonText: {
    fontSize: 15,
    fontFamily: Fonts.heading,
    color: Colors.purple800,
  },
  homeButton: {
    backgroundColor: Colors.blue500,
    borderRadius: 12,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  homeButtonText: {
    fontSize: 16,
    fontFamily: Fonts.heading,
    color: Colors.paper,
  },
  instructionsCard: {
    backgroundColor: '#FFF8E1',
    borderRadius: 12,
    padding: 15,
  },
  instructionsTitle: {
    fontSize: 16,
    fontFamily: Fonts.heading,
    color: '#F57F17',
    marginBottom: 8,
  },
  instructionText: {
    fontSize: 13,
    fontFamily: Fonts.body,
    color: Colors.ink2,
    marginBottom: 4,
  },
});
