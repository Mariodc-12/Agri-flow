import DeleteAccount from '../components/DeleteAccount';
import React, { useEffect, useState } from 'react';
import { LanguagePicker, useT } from '../i18n';
import Avatar from '../components/Avatar';
import BrandLogo from '../components/BrandLogo';
import { 
  View, 
  Text, 
  StyleSheet, 
  TouchableOpacity, 
  FlatList, 
  ActivityIndicator, 
  RefreshControl, 
  Platform,
  Alert,
  SafeAreaView,
  StatusBar,
  Image
} from 'react-native';

declare const process: {
  env: {
    EXPO_PUBLIC_API_URL?: string;
  };
};

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;

interface ProfileProps {
  user: { id: string; name: string; location: string; phone?: string; isAdmin?: boolean; kycStatus?: string; avatarUrl?: string | null };
  onLogout: () => void;
  onOpenEditProfile: () => void;
  onOpenNotifications: () => void;
  onOpenKyc: () => void;
  onOpenDashboard: () => void;
  onOpenLegal: (kind: 'terms' | 'privacy' | 'help') => void;
}

export default function ProfileScreen({ user, onLogout, onOpenEditProfile, onOpenNotifications, onOpenKyc, onOpenDashboard, onOpenLegal }: ProfileProps) {
  const t = useT();
  const [myProducts, setMyProducts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchMyListings = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/products/my-listings/${user.id}`);
      const data = await response.json();
      setMyProducts(data);
    } catch (error) {
      console.error("Error fetching my listings:", error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchMyListings();
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    fetchMyListings();
  };

  const showAlert = (title: string, message: string, onOk?: () => void) => {
    if (Platform.OS === 'web') {
      alert(`${title}: ${message}`);
      if (onOk) onOk();
    } else {
      Alert.alert(title, message, [{ text: "OK", onPress: onOk }]);
    }
  };

  const handleMarkSold = (productId: string, crop: string) => {
    const doMarkSold = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/products/${productId}/mark-sold`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ farmerId: user.id }),
        });
        if (response.ok) {
          showAlert("Marked as Sold ✅", `${crop} has been marked as sold and removed from the live marketplace.`);
          fetchMyListings();
        } else {
          const errorData = await response.json();
          showAlert("Action Failed", errorData.message || "Could not update this listing.");
        }
      } catch (error) {
        showAlert("Error", "Network issue while updating the listing.");
      }
    };

    if (Platform.OS === 'web') {
      if (window.confirm(`Mark "${crop}" as sold? It will be removed from the live marketplace.`)) {
        doMarkSold();
      }
    } else {
      Alert.alert(
        "Mark as Sold?",
        `Mark "${crop}" as sold? It will be removed from the live marketplace.`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Mark Sold", onPress: doMarkSold }
        ]
      );
    }
  };

  const handleDeleteListing = (productId: string, crop: string) => {
    const doDelete = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/products/${productId}`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ farmerId: user.id }),
        });
        if (response.ok) {
          showAlert("Listing Removed", `${crop} has been removed from the marketplace.`);
          fetchMyListings();
        } else {
          const errorData = await response.json();
          showAlert("Action Failed", errorData.message || "Could not remove this listing.");
        }
      } catch (error) {
        showAlert("Error", "Network issue while removing the listing.");
      }
    };

    if (Platform.OS === 'web') {
      if (window.confirm(`Remove "${crop}" from the marketplace? This cannot be undone.`)) {
        doDelete();
      }
    } else {
      Alert.alert(
        "Remove Listing?",
        `Remove "${crop}" from the marketplace? This cannot be undone.`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Remove", style: "destructive", onPress: doDelete }
        ]
      );
    }
  };

  const getStatusStyle = (status: string) => {
    const s = status?.toLowerCase();
    if (s === 'sold') {
      return { bg: '#FEF2F2', text: '#EF4444' };
    }
    if (s === 'removed') {
      return { bg: '#F4F7F5', text: '#586B62' };
    }
    if (s === 'pending' || s === 'locked' || s === 'pending_delivery') {
      return { bg: '#E5EEF6', text: '#315F91' };
    }
    return { bg: '#DCFCE7', text: '#15803D' };
  };

  const renderInventoryItem = ({ item }: any) => {
    const statusTheme = getStatusStyle(item.status);
    const statusLabel = (item.status || 'Active')
      .replace(/^RESERVED_/, '')
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/\b\w/g, (letter: string) => letter.toUpperCase());
    const isAvailable = item.status?.toUpperCase() === 'AVAILABLE';

    return (
      <View style={styles.inventoryCard}>
        <View style={styles.inventoryTopRow}>
          {item.images && item.images.length > 0 && (
            <Image source={{ uri: item.images[0] }} style={styles.inventoryThumb} />
          )}
          <View style={styles.inventoryMain}>
            <Text style={styles.inventoryName}>{item.crop}</Text>
            <Text style={styles.inventoryDetails}>
              {item.quantity} {item.unit} — <Text style={styles.priceText}>₦{item.price?.toLocaleString()}</Text>
            </Text>
          </View>
          <View style={[styles.statusBadge, { backgroundColor: statusTheme.bg }]}>
            <Text style={[styles.statusText, { color: statusTheme.text }]}>
              {statusLabel}
            </Text>
          </View>
        </View>

        {isAvailable && (
          <View style={styles.inventoryActions}>
            <TouchableOpacity 
              style={styles.soldButton} 
              onPress={() => handleMarkSold(item.id, item.crop)}
              activeOpacity={0.8}
            >
              <Text style={styles.soldButtonText}>Mark as Sold</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={styles.deleteButton} 
              onPress={() => handleDeleteListing(item.id, item.crop)}
              activeOpacity={0.8}
            >
              <Text style={styles.deleteButtonText}>Remove</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  };

  const ListHeader = () => (
    <>
      {/* Header Profile Hero */}
      <View style={styles.header}>
        <BrandLogo />
        <TouchableOpacity style={styles.avatarWrap} onPress={onOpenEditProfile} activeOpacity={0.85} accessibilityLabel="Change profile picture">
          <Avatar name={user.name} uri={user.avatarUrl} size={88} verified={user.kycStatus === 'VERIFIED'} />
          <View style={styles.avatarBadge}><Text style={styles.avatarBadgeText}>✎</Text></View>
        </TouchableOpacity>
        <Text style={styles.userName} numberOfLines={2} adjustsFontSizeToFit>
          {user.name?.trim() || 'AgriFlow Farmer'}
        </Text>
        <View style={styles.locationChip}>
          <Text style={styles.userLocation} numberOfLines={2}>
            {user.location?.trim() ? `📍 ${user.location.trim()}` : '📍 Location not added'}
          </Text>
        </View>
      </View>

      {/* Floating Stats Container */}
      <View style={styles.statsContainer}>
        <View style={styles.statBox}>
          <Text style={styles.statNumber}>{myProducts.length}</Text>
          <Text style={styles.statLabel}>Active Listings</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statBox}>
          <View style={styles.verifiedBadge}>
            <Text style={styles.verifiedIcon}>{user.kycStatus === 'VERIFIED' ? '✓' : user.kycStatus === 'PENDING' ? '…' : '!'}</Text>
            <Text style={styles.statNumber}>
              {user.kycStatus === 'VERIFIED' ? 'Verified' : user.kycStatus === 'PENDING' ? 'In review' : user.kycStatus === 'REJECTED' ? 'Rejected' : 'Unverified'}
            </Text>
          </View>
          <Text style={styles.statLabel}>Farmer Status</Text>
        </View>
      </View>

      {/* Inventory Section Title */}
      <View style={styles.inventoryHeader}>
        <View>
          <Text style={styles.sectionTitle}>Your Inventory</Text>
          <Text style={styles.sectionSubtitle}>Manage your listed crops</Text>
        </View>
        <TouchableOpacity onPress={onRefresh} style={styles.refreshButton}>
          <Text style={styles.refreshText}>🔄 Refresh</Text>
        </TouchableOpacity>
      </View>
    </>
  );

  const ListFooter = () => (
    <View style={styles.footerContainer}>
      <Text style={styles.menuSectionTitle}>{t('Account Options')}</Text>
      <Text style={[styles.menuSectionTitle, { marginTop: 0, fontSize: 13 }]}>{t('Language')}</Text>
      <View style={{ marginBottom: 14, alignItems: 'flex-start' }}><LanguagePicker /></View>
      
      <View style={styles.menuGroup}>
        {user.kycStatus !== 'VERIFIED' && !user.isAdmin && (
          <TouchableOpacity style={styles.menuItem} activeOpacity={0.7} onPress={onOpenKyc}>
            <Text style={styles.menuIcon}>🪪</Text>
            <Text style={styles.menuText}>{t('Verify your account')}</Text>
            <Text style={styles.menuChevron}>›</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity style={styles.menuItem} activeOpacity={0.7} onPress={onOpenDashboard}>
          <Text style={styles.menuIcon}>📊</Text>
          <Text style={styles.menuText}>{t('My dashboard')}</Text>
          <Text style={styles.menuChevron}>›</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.menuItem} activeOpacity={0.7} onPress={onOpenEditProfile}>
          <Text style={styles.menuIcon}>👤</Text>
          <Text style={styles.menuText}>{t('Edit Profile')}</Text>
          <Text style={styles.menuChevron}>›</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.menuItem} activeOpacity={0.7} onPress={onOpenNotifications}>
          <Text style={styles.menuIcon}>🔔</Text>
          <Text style={styles.menuText}>{t('Notifications')}</Text>
          <Text style={styles.menuChevron}>›</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.menuItem} activeOpacity={0.7} onPress={() => onOpenLegal('help')}>
          <Text style={styles.menuIcon}>💬</Text>
          <Text style={styles.menuText}>{t('Help & support')}</Text>
          <Text style={styles.menuChevron}>›</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.menuItem} activeOpacity={0.7} onPress={() => onOpenLegal('terms')}>
          <Text style={styles.menuIcon}>📄</Text>
          <Text style={styles.menuText}>{t('Terms of Use')}</Text>
          <Text style={styles.menuChevron}>›</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.menuItem} activeOpacity={0.7} onPress={() => onOpenLegal('privacy')}>
          <Text style={styles.menuIcon}>🔒</Text>
          <Text style={styles.menuText}>{t('Privacy Policy')}</Text>
          <Text style={styles.menuChevron}>›</Text>
        </TouchableOpacity>


      </View>

      <TouchableOpacity style={styles.logoutButton} onPress={onLogout} activeOpacity={0.8}>
        <Text style={styles.logoutText}>{t('Log Out')}</Text>
      </TouchableOpacity>

      {!user?.isAdmin && <DeleteAccount onDeleted={onLogout} />}

      <Text style={styles.version}>AgriFlow v1.0.4 - Beta</Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#EAF4EE" />
      
      {loading ? (
        <View style={styles.centerLoading}>
          <ActivityIndicator size="large" color="#236B4C" />
          <Text style={styles.loadingText}>Loading profile & listings...</Text>
        </View>
      ) : (
        <FlatList
          data={myProducts}
          keyExtractor={(item, index) => item.id ? item.id.toString() : index.toString()}
          renderItem={renderInventoryItem}
          ListHeaderComponent={ListHeader}
          ListFooterComponent={ListFooter}
          contentContainerStyle={styles.listPadding}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl 
              refreshing={refreshing} 
              onRefresh={onRefresh} 
              tintColor="#236B4C" 
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyIcon}>📦</Text>
              <Text style={styles.emptyTitle}>No Listings Available</Text>
              <Text style={styles.emptyText}>You haven't added any produce to the marketplace yet.</Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { 
    flex: 1, 
    backgroundColor: '#F4F7F5' 
  },
  centerLoading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center'
  },
  loadingText: {
    marginTop: 12,
    color: '#586B62',
    fontSize: 14,
    fontWeight: '500'
  },
  header: {
    backgroundColor: '#EAF4EE',
    paddingTop: Platform.OS === 'android' ? 28 : 16,
    paddingHorizontal: 20,
    paddingBottom: 48,
    alignItems: 'center',
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
  },
  avatarWrap: { alignSelf: 'center', marginTop: 18, marginBottom: 12 },
  avatarBadge: { position: 'absolute', right: -2, bottom: -2, width: 28, height: 28, borderRadius: 14, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#DCE6E0' },
  avatarBadgeText: { fontSize: 14, color: '#236B4C' },
  avatarPlaceholder: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignSelf: 'center',
    backgroundColor: '#236B4C',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 18,
    marginBottom: 12,
    borderWidth: 4,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  avatarText: { 
    width: '100%',
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
    lineHeight: 44,
    fontSize: 36, 
    fontWeight: '800', 
    color: 'white' 
  },
  userName: { 
    maxWidth: '100%',
    textAlign: 'center',
    fontSize: 24, 
    fontWeight: '800', 
    color: '#123A2B',
    letterSpacing: -0.5 
  },
  locationChip: {
    maxWidth: '100%',
    backgroundColor: '#DCEDE3',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 12,
    marginTop: 8
  },
  userLocation: { 
    color: '#315F45', 
    fontSize: 13, 
    fontWeight: '600',
    textAlign: 'center' 
  },
  statsContainer: {
    flexDirection: 'row',
    backgroundColor: 'white',
    marginHorizontal: 20,
    marginTop: -30,
    borderRadius: 20,
    paddingVertical: 18,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: '#DCE5DF',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 3,
  },
  statBox: { 
    flex: 1, 
    alignItems: 'center',
    justifyContent: 'center' 
  },
  statDivider: { 
    width: 1, 
    height: '70%', 
    backgroundColor: '#DCE5DF',
    alignSelf: 'center' 
  },
  statNumber: { 
    fontSize: 20, 
    fontWeight: '800', 
    color: '#064E3B' 
  },
  statLabel: { 
    fontSize: 12, 
    color: '#586B62', 
    fontWeight: '500',
    marginTop: 2 
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4
  },
  verifiedIcon: {
    color: '#236B4C',
    fontWeight: '900',
    fontSize: 14
  },
  inventoryHeader: { 
    flexDirection: 'row', 
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingHorizontal: 20, 
    marginTop: 28, 
    marginBottom: 14 
  },
  sectionTitle: { 
    fontSize: 20, 
    fontWeight: '800', 
    color: '#0F172A',
    letterSpacing: -0.3 
  },
  sectionSubtitle: {
    fontSize: 12,
    color: '#586B62',
    marginTop: 2
  },
  refreshButton: {
    backgroundColor: '#F4F7F5',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8
  },
  refreshText: { 
    color: '#236B4C', 
    fontSize: 12,
    fontWeight: '700' 
  },
  listPadding: { 
    paddingBottom: 40 
  },
  inventoryCard: { 
    backgroundColor: 'white', 
    padding: 16, 
    borderRadius: 16, 
    marginHorizontal: 20,
    marginBottom: 10, 
    borderWidth: 1, 
    borderColor: '#DCE5DF',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  inventoryTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
    alignItems: 'center',
    rowGap: 8,
  },
  inventoryThumb: {
    width: 48,
    height: 48,
    borderRadius: 10,
    marginRight: 12,
    backgroundColor: '#F4F7F5',
  },
  inventoryMain: {
    flex: 1,
    minWidth: 120,
    marginRight: 10,
  },
  inventoryName: { 
    fontSize: 16, 
    fontWeight: '700', 
    color: '#0F172A' 
  },
  inventoryDetails: { 
    fontSize: 13, 
    color: '#586B62', 
    marginTop: 4 
  },
  dot: {
    color: '#CBD5E1'
  },
  priceText: {
    color: '#236B4C',
    fontWeight: '700'
  },
  statusBadge: { 
    paddingHorizontal: 10, 
    paddingVertical: 6, 
    borderRadius: 8,
    flexShrink: 0,
    maxWidth: '100%',
  },
  statusText: { 
    fontSize: 11, 
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    flexShrink: 1,
    textAlign: 'center',
  },
  inventoryActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F4F7F5',
  },
  soldButton: {
    flex: 1,
    backgroundColor: '#EAF4EE',
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#C8DED0',
  },
  soldButtonText: {
    color: '#15803D',
    fontWeight: '700',
    fontSize: 12,
  },
  deleteButton: {
    flex: 1,
    backgroundColor: '#FEF2F2',
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  deleteButtonText: {
    color: '#DC2626',
    fontWeight: '700',
    fontSize: 12,
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 30,
    paddingHorizontal: 20,
    backgroundColor: 'white',
    marginHorizontal: 20,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#DCE5DF',
    borderStyle: 'dashed'
  },
  emptyIcon: {
    fontSize: 32,
    marginBottom: 8
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1E293B'
  },
  emptyText: { 
    textAlign: 'center', 
    color: '#94A3B8', 
    fontSize: 12,
    marginTop: 4 
  },
  footerContainer: {
    paddingHorizontal: 20,
    marginTop: 24
  },
  menuSectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#94A3B8',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 10
  },
  menuGroup: {
    backgroundColor: 'white',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#DCE5DF',
    overflow: 'hidden',
    marginBottom: 20
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F4F7F5'
  },
  menuIcon: {
    fontSize: 16,
    marginRight: 12
  },
  menuText: { 
    flex: 1,
    fontSize: 15, 
    color: '#1E293B', 
    fontWeight: '600' 
  },
  menuChevron: {
    fontSize: 18,
    color: '#94A3B8',
    fontWeight: '600'
  },
  logoutButton: { 
    backgroundColor: '#FEF2F2',
    padding: 16, 
    borderRadius: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#FEE2E2'
  },
  logoutText: { 
    color: '#EF4444', 
    fontWeight: '800', 
    fontSize: 15 
  },
  version: { 
    textAlign: 'center', 
    color: '#94A3B8', 
    fontSize: 12, 
    marginTop: 20,
    fontWeight: '500'
  }
});