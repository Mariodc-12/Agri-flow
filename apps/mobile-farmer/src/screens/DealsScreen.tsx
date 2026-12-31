import React, { useEffect, useState } from 'react';
import { useT } from '../i18n';
import BrandLogo from '../components/BrandLogo';
import RateSeller from '../components/RateSeller';
import PaymentSheet from '../components/PaymentSheet';
import ReportProblem from '../components/ReportProblem';
import DeliveryActions from '../components/DeliveryActions';
import DealChat from '../components/DealChat';
import CounterOffer from '../components/CounterOffer';
import { 
  View, 
  Text, 
  StyleSheet, 
  FlatList, 
  TouchableOpacity, 
  ActivityIndicator, 
  Alert,
  Linking,
  RefreshControl,
  SafeAreaView,
  StatusBar,
  Platform
} from 'react-native';

declare const process: {
  env: {
    EXPO_PUBLIC_API_URL?: string;
  };
};

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL;

const TABS = ['All Deals', 'Pending Offers', 'Awaiting Payment', 'Completed'];

export default function DealsScreen({ user }: { user: any }) {
  const t = useT();
  const [deals, setDeals] = useState<any[]>([]);
  const [filteredDeals, setFilteredDeals] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState('All Deals');

  const fetchDeals = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/products/deals/${user.id}`);
      const data = await response.json();
      setDeals(data);
      applyFilter(data, activeTab);
    } catch (error) {
      console.error("Deals fetch error:", error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchDeals();
  }, []);

  const applyFilter = (data: any[], tab: string) => {
    if (tab === 'Pending Offers') {
      setFilteredDeals(data.filter((item) => item.status === 'PENDING'));
    } else if (tab === 'Awaiting Payment') {
      setFilteredDeals(data.filter((item) => item.status === 'AWAITING_PAYMENT' || item.status === 'LOCKED'));
    } else if (tab === 'Completed') {
      setFilteredDeals(data.filter((item) => item.status === 'COMPLETED' || item.status === 'REFUNDED'));
    } else {
      setFilteredDeals(data);
    }
  };

  const handleTabChange = (tab: string) => {
    setActiveTab(tab);
    applyFilter(deals, tab);
  };

  const showAlert = (title: string, message: string, onOk?: () => void) => {
    if (Platform.OS === 'web') {
      alert(`${title}: ${message}`);
      if (onOk) onOk();
    } else {
      Alert.alert(title, message, [{ text: "OK", onPress: onOk }]);
    }
  };

  const handleComplete = async (transactionId: string) => {
    const doComplete = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/products/transactions/${transactionId}/complete`, {
          method: 'PATCH'
        });
        if (response.ok) {
          showAlert("Success! ✅", "Delivery confirmed for this paid transaction.");
          fetchDeals();
        } else {
          const errorData = await response.json();
          showAlert("Action Failed", errorData.message || "Could not complete transaction. Try again.");
        }
      } catch (error) {
        showAlert("Error", "Network issue while completing transaction.");
      }
    };

    if (Platform.OS === 'web') {
      const confirmed = window.confirm(
        "Confirm Produce Delivery: By confirming, you verify that you have received the shipment in good condition and authorize releasing escrow funds to the seller."
      );
      if (confirmed) doComplete();
    } else {
      Alert.alert(
        "Confirm Produce Delivery",
        "By confirming, you verify that you have received the shipment in good condition and authorize releasing escrow funds to the seller.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Release Escrow Funds", onPress: doComplete }
        ]
      );
    }
  };

  const handleCancelUnpaid = async (transactionId: string) => {
    const message = 'Cancel this accepted offer? The unpaid reservation will be released and the listing can receive new offers.';
    const proceed = () => {
      fetch(API_BASE_URL + '/products/transactions/' + transactionId + '/cancel-unpaid', { method: 'PATCH' })
        .then(async response => {
          const body = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(body.message || 'Unable to cancel reservation.');
          showAlert('Reservation cancelled', 'The listing is available for new offers again.');
          fetchDeals();
        })
        .catch(error => showAlert('Action failed', error instanceof Error ? error.message : 'Unable to cancel reservation.'));
    };
    if (Platform.OS === 'web') { if (window.confirm(message)) proceed(); }
    else Alert.alert('Cancel reservation?', message, [
      { text: 'Keep offer', style: 'cancel' },
      { text: 'Cancel reservation', style: 'destructive', onPress: proceed },
    ]);
  };
  const handleAcceptOffer = async (transactionId: string) => {
    const doAccept = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/products/transactions/${transactionId}/accept`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ farmerId: user.id }),
        });
        if (response.ok) {
          showAlert("Offer Accepted", "The listing is reserved while the buyer pays. You will be notified when the payment is secured. Never take money outside the app.");
          fetchDeals();
        } else {
          const errorData = await response.json();
          showAlert("Action Failed", errorData.message || "Could not accept this offer.");
        }
      } catch (error) {
        showAlert("Error", "Network issue while accepting the offer.");
      }
    };

    if (Platform.OS === 'web') {
      const confirmed = window.confirm(
        "Accept This Offer? The listing will be reserved while payment is pending, and other pending offers will be declined. The buyer then has limited time to pay through AgriFlow."
      );
      if (confirmed) doAccept();
    } else {
      Alert.alert(
        "Accept This Offer?",
        "The listing will be reserved while payment is pending, and other pending offers will be declined. The buyer then has limited time to pay through AgriFlow.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Accept Offer", onPress: doAccept }
        ]
      );
    }
  };

  const handleRejectOffer = async (transactionId: string) => {
    const doReject = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/products/transactions/${transactionId}/reject`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ farmerId: user.id }),
        });
        if (response.ok) {
          showAlert("Offer Declined", "The buyer has been notified.");
          fetchDeals();
        } else {
          const errorData = await response.json();
          showAlert("Action Failed", errorData.message || "Could not decline this offer.");
        }
      } catch (error) {
        showAlert("Error", "Network issue while declining the offer.");
      }
    };

    if (Platform.OS === 'web') {
      const confirmed = window.confirm(
        "Decline This Offer? The buyer will be notified that their offer was declined."
      );
      if (confirmed) doReject();
    } else {
      Alert.alert(
        "Decline This Offer?",
        "The buyer will be notified that their offer was declined.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Decline Offer", style: "destructive", onPress: doReject }
        ]
      );
    }
  };

  const getStatusBadgeTheme = (status: string) => {
    switch (status) {
      case 'PENDING':
        return { bg: '#DBEAFE', text: '#1D4ED8', label: '🕒 Offer Pending' };
      case 'AWAITING_PAYMENT':
        return { bg: '#FEF3C7', text: '#92400E', label: 'Awaiting Payment' };
      case 'LOCKED':
        return { bg: '#E5EEF6', text: '#315F91', label: '🔒 Paid · held by AgriFlow' };
      case 'REFUNDED':
        return { bg: '#F1F5F9', text: '#475569', label: 'Refunded' };
      case 'EXPIRED':
        return { bg: '#F1F5F9', text: '#475569', label: 'Expired' };
      case 'CANCELLED':
        return { bg: '#F1F5F9', text: '#475569', label: 'Cancelled' };
      case 'COMPLETED':
        return { bg: '#DCFCE7', text: '#15803D', label: '✅ Completed' };
      case 'REJECTED':
        return { bg: '#FEE2E2', text: '#DC2626', label: '❌ Declined' };
      default:
        return { bg: '#F4F7F5', text: '#586B62', label: status || 'Pending' };
    }
  };

  const renderDeal = ({ item }: any) => {
    const isBuyer = item.buyerId === user.id;
    const isFarmer = item.farmerId === user.id;
    const counterPartyName = isBuyer ? item.farmer?.name : item.buyer?.name;
    const counterPartyPhone = isBuyer ? item.farmer?.phone : item.buyer?.phone;
    const statusTheme = getStatusBadgeTheme(item.status);

    return (
      <View style={styles.dealCard}>
        {/* Top Header Row */}
        <View style={styles.dealHeader}>
          <View style={styles.headerLeft}>
            <Text style={styles.cropText}>{item.product?.crop || 'Agri Product'}</Text>
            <View style={styles.roleChip}>
              <Text style={styles.roleChipText}>{isBuyer ? 'BUYING' : 'SELLING'}</Text>
            </View>
          </View>

          <View style={[styles.statusBadge, { backgroundColor: statusTheme.bg }]}>
            <Text style={[styles.statusText, { color: statusTheme.text }]}>
              {statusTheme.label}
            </Text>
          </View>
        </View>

        {/* Transaction Amount */}
        <View style={styles.priceContainer}>
          <Text style={styles.amountLabel}>
            {item.status === 'PENDING' ? 'OFFER AMOUNT' : 'TRANSACTION VALUE'}
          </Text>
          <Text style={styles.amount}>₦{item.totalAmount?.toLocaleString()}</Text>
        </View>

        {/* Metadata Details */}
        <View style={styles.detailsGroup}>
          <View style={styles.infoRow}>
            <Text style={styles.label}>{isBuyer ? 'Seller:' : 'Buyer:'}</Text>
            <Text style={styles.value} numberOfLines={1}>
              {counterPartyName || 'AgriFlow Member'}
            </Text>
          </View>

          {item.product?.location && (
            <View style={styles.infoRow}>
              <Text style={styles.label}>Location:</Text>
              <Text style={styles.value}>📍 {item.product.location}</Text>
            </View>
          )}

          {item.status === 'AWAITING_PAYMENT' && !!item.paymentDueAt && (
            <View style={styles.infoRow}>
              <Text style={styles.label}>Reserved until:</Text>
              <Text style={styles.value}>
                {new Date(item.paymentDueAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
              </Text>
            </View>
          )}
        </View>

        {/* Action Buttons */}
        <View style={styles.actionRow}>
          <View style={styles.btnLine}>
          <TouchableOpacity 
            style={styles.contactBtn}
            onPress={() => {
              if (counterPartyPhone) {
                Linking.openURL(`tel:${counterPartyPhone}`);
              } else {
                showAlert("Unavailable", "Contact phone number is not available.");
              }
            }}
            activeOpacity={0.7}
          >
            <Text style={styles.contactBtnText}>📞 {t('Contact')}</Text>
          </TouchableOpacity>

          {/* Pending offer: whoever did not set the current price answers; the other can withdraw */}
          {item.status === 'PENDING' && (() => {
            const myTurn = (item.offerBy === 'BUYER' && isFarmer && !isBuyer) || (item.offerBy === 'FARMER' && isBuyer);
            return myTurn ? (
              <>
                <TouchableOpacity style={styles.rejectBtn} onPress={() => handleRejectOffer(item.id)} activeOpacity={0.8}>
                  <Text style={styles.rejectBtnText}>{t('Decline')}</Text>
                </TouchableOpacity>
                <CounterOffer dealId={item.id} asking={item.product?.price ?? item.totalAmount} onDone={fetchDeals} />
                <TouchableOpacity style={styles.completeBtn} onPress={() => handleAcceptOffer(item.id)} activeOpacity={0.8}>
                  <Text style={styles.completeBtnText}>{t('Accept')} ₦{Math.round(item.totalAmount).toLocaleString('en-NG')}</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <View style={styles.waitingChip}>
                  <Text style={styles.waitingChipText}>Waiting for the {isBuyer ? 'seller' : 'buyer'}…</Text>
                </View>
                <TouchableOpacity style={styles.rejectBtn} onPress={() => handleRejectOffer(item.id)} activeOpacity={0.8}>
                  <Text style={styles.rejectBtnText}>{t('Withdraw')}</Text>
                </TouchableOpacity>
              </>
            );
          })()}
          </View>

          {/* Buyer: confirm delivery once locked */}
          {(isBuyer || isFarmer) && item.status === 'AWAITING_PAYMENT' && (
            <TouchableOpacity style={[styles.rejectBtn, styles.fullBtn]} onPress={() => handleCancelUnpaid(item.id)} activeOpacity={0.8}>
              <Text style={styles.rejectBtnText}>Cancel reservation</Text>
            </TouchableOpacity>
          )}

          {['PENDING', 'AWAITING_PAYMENT', 'LOCKED', 'COMPLETED'].includes(item.status) && (
            <DealChat dealId={item.id} myId={user.id} />
          )}

          {isBuyer && item.status === 'AWAITING_PAYMENT' && (
            <PaymentSheet dealId={item.id} amount={item.totalAmount} paymentStatus={item.paymentStatus} onChanged={fetchDeals} />
          )}
          {isFarmer && !isBuyer && item.status === 'AWAITING_PAYMENT' && (
            <Text style={styles.noteText}>
              {item.paymentStatus === 'PENDING_CONFIRMATION' ? 'The buyer says they sent a bank transfer. AgriFlow is confirming it.' : 'Waiting for the buyer to pay. Do not deliver until the payment is secured.'}
            </Text>
          )}
          {item.status === 'LOCKED' && item.disputeStatus === 'OPEN' && (
            <Text style={styles.noteText}>⚠️ A problem was reported on this deal. AgriFlow is reviewing it and your money stays held.</Text>
          )}
          {isFarmer && !isBuyer && item.status === 'LOCKED' && item.disputeStatus !== 'OPEN' && (
            <Text style={styles.noteText}>Payment is secured. Deliver to the buyer. You are paid after they confirm delivery.</Text>
          )}
          {item.status === 'LOCKED' && item.paymentStatus === 'PAID' && item.disputeStatus !== 'OPEN' && (
            <DeliveryActions deal={item} isFarmer={isFarmer && !isBuyer} onChanged={fetchDeals} />
          )}
          {isBuyer && item.status === 'LOCKED' && item.paymentStatus === 'PAID' && item.disputeStatus !== 'OPEN' && (
            <ReportProblem dealId={item.id} onDone={fetchDeals} />
          )}
          {!!item.disputeNote && (
            <Text style={styles.noteText}>AgriFlow decision: {item.disputeNote}</Text>
          )}
          {isFarmer && !isBuyer && (['PAYOUT_PENDING', 'PAYOUT_PROCESSING', 'PAYOUT_FAILED', 'PAID_OUT'].includes(item.settlementStatus)) && (
            <Text style={styles.noteText}>
              {item.settlementStatus === 'PAID_OUT'
                ? `Paid out ₦${Math.round(item.totalAmount - item.serviceFee).toLocaleString('en-NG')} to your bank account.`
                : `Payout of ₦${Math.round(item.totalAmount - item.serviceFee).toLocaleString('en-NG')} is being prepared. Save your bank details in Edit Profile.`}
            </Text>
          )}
          {isBuyer && (['REFUND_PENDING', 'REFUND_PROCESSING', 'REFUNDED'].includes(item.settlementStatus)) && (
            <Text style={styles.noteText}>
              {item.settlementStatus === 'REFUNDED' ? 'Your refund has been sent.' : 'Your refund is being prepared.'}
            </Text>
          )}
          {isBuyer && item.status === 'LOCKED' && item.paymentStatus === 'PAID' && item.disputeStatus !== 'OPEN' && (
            <TouchableOpacity 
              style={[styles.completeBtn, styles.fullBtn]}
              onPress={() => handleComplete(item.id)}
              activeOpacity={0.8}
            >
              <Text style={styles.completeBtnText}>Confirm Delivery</Text>
            </TouchableOpacity>
          )}
          {isBuyer && item.status === 'COMPLETED' && (
            <RateSeller dealId={item.id} sellerName={item.farmer?.name} existing={item.myRating ?? null} onRated={fetchDeals} />
          )}
          {isFarmer && !isBuyer && item.status === 'COMPLETED' && !!item.myRating && (
            <Text style={{ marginTop: 10, fontSize: 12, color: '#52665E', fontWeight: '600' }}>
              The buyer rated you <Text style={{ color: '#E0A800' }}>{'★'.repeat(item.myRating) + '☆'.repeat(5 - item.myRating)}</Text>
            </Text>
          )}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#F4F7F5" />
      
      {/* Header */}
      <View style={styles.headerContainer}>
        <BrandLogo />
        <View style={styles.headingRow}>
          <View style={styles.headingCopy}>
            <Text style={styles.title}>{t('Your Deals')} 🤝</Text>
            <Text style={styles.subtitle}>Track offers, payment status and purchase history</Text>
          </View>
          <View style={styles.dealBadge}>
            <Text style={styles.dealBadgeText}>{filteredDeals.length}</Text>
          </View>
        </View>
      </View>

      {/* Filter Tabs */}
      <FlatList
        horizontal
        style={styles.tabsList}
        showsHorizontalScrollIndicator={false}
        data={TABS}
        keyExtractor={(item) => item}
        contentContainerStyle={styles.tabContainer}
        renderItem={({ item: tab }) => {
          const isActive = activeTab === tab;
          return (
            <TouchableOpacity
              style={[styles.tab, isActive && styles.activeTab]}
              onPress={() => handleTabChange(tab)}
              activeOpacity={0.7}
            >
              <Text style={[styles.tabText, isActive && styles.activeTabText]}>
                {t(tab)}
              </Text>
            </TouchableOpacity>
          );
        }}
      />

      {/* List Content */}
      {loading ? (
        <View style={styles.centerLoading}>
          <ActivityIndicator size="large" color="#236B4C" />
          <Text style={styles.loadingText}>Fetching your deals...</Text>
        </View>
      ) : (
        <FlatList
          data={filteredDeals}
          keyExtractor={(item, index) => item.id ? item.id.toString() : index.toString()}
          renderItem={renderDeal}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl 
              refreshing={refreshing} 
              onRefresh={() => {
                setRefreshing(true);
                fetchDeals();
              }}
              tintColor="#236B4C"
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyIcon}>📜</Text>
              <Text style={styles.emptyTitle}>No Deals Found</Text>
              <Text style={styles.emptySubtext}>
                {activeTab === 'All Deals' 
                  ? "You have no offers or past transaction records yet."
                  : `There are currently no deals categorized under "${activeTab}".`}
              </Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  noteText: { marginTop: 10, fontSize: 12.5, color: '#52665E', fontWeight: '600', lineHeight: 18 },
  container: { 
    flex: 1, 
    backgroundColor: '#F4F7F5' 
  },
  headerContainer: {
    flexDirection: 'column',
    alignItems: 'stretch',
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'android' ? 24 : 14,
    paddingBottom: 14,
    gap: 12
  },
  headingRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12
  },
  headingCopy: {
    flex: 1,
    minWidth: 0
  },
  title: { 
    fontSize: 26, 
    fontWeight: '800', 
    color: '#0F172A',
    letterSpacing: -0.5
  },
  subtitle: {
    fontSize: 13,
    color: '#586B62',
    marginTop: 2
  },
  dealBadge: {
    backgroundColor: '#DCE5DF',
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center'
  },
  dealBadgeText: {
    color: '#334155',
    fontSize: 13,
    fontWeight: '800'
  },
  tabsList: {
    flexGrow: 0,
    flexShrink: 0,
    height: 48,
    marginBottom: 12,
  },
  tabContainer: {
    paddingHorizontal: 20,
    gap: 8,
    alignItems: 'center',
  },
  tab: {
    minHeight: 36,
    paddingVertical: 8,
    paddingHorizontal: 14,
    backgroundColor: '#DCE5DF',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  activeTab: {
    backgroundColor: '#236B4C'
  },
  tabText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569'
  },
  activeTabText: {
    color: 'white'
  },
  centerLoading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center'
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: '#586B62',
    fontWeight: '500'
  },
  listContent: { 
    paddingHorizontal: 20,
    paddingBottom: 40 
  },
  dealCard: { 
    backgroundColor: 'white', 
    borderRadius: 20, 
    padding: 16, 
    marginBottom: 14, 
    borderWidth: 1, 
    borderColor: '#DCE5DF',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2
  },
  dealHeader: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'flex-start' 
  },
  headerLeft: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
    marginRight: 8
  },
  cropText: { 
    flexShrink: 1,
    fontSize: 18, 
    fontWeight: '700', 
    color: '#0F172A' 
  },
  roleChip: {
    backgroundColor: '#F4F7F5',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6
  },
  roleChipText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#475569',
    letterSpacing: 0.5
  },
  statusBadge: { 
    paddingHorizontal: 10, 
    paddingVertical: 4, 
    borderRadius: 8 
  },
  statusText: { 
    fontSize: 11, 
    fontWeight: '700' 
  },
  priceContainer: {
    marginTop: 12,
    marginBottom: 12,
    backgroundColor: '#F4F7F5',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#F4F7F5'
  },
  amountLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.5,
    marginBottom: 2
  },
  amount: { 
    fontSize: 20, 
    fontWeight: '800', 
    color: '#236B4C' 
  },
  detailsGroup: {
    gap: 6,
    marginBottom: 16
  },
  infoRow: { 
    flexDirection: 'row', 
    alignItems: 'center' 
  },
  label: { 
    color: '#94A3B8', 
    fontSize: 13,
    fontWeight: '500',
    marginRight: 6,
    width: 60
  },
  value: { 
    fontWeight: '600', 
    color: '#1E293B',
    fontSize: 13,
    flex: 1
  },
  actionRow: { 
    flexDirection: 'column', 
    gap: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F4F7F5'
  },
  btnLine: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  fullBtn: { flex: 0, alignSelf: 'stretch' },
  contactBtn: { 
    flex: 1, 
    minWidth: 110,
    backgroundColor: '#F4F7F5', 
    height: 44, 
    borderRadius: 12, 
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#DCE5DF'
  },
  contactBtnText: { 
    color: '#334155', 
    fontWeight: '700',
    fontSize: 13
  },
  completeBtn: { 
    flex: 1.5, 
    minWidth: 140,
    paddingHorizontal: 8,
    backgroundColor: '#236B4C', 
    height: 44, 
    borderRadius: 12, 
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#236B4C',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2
  },
  completeBtnText: { 
    color: 'white', 
    fontWeight: '700',
    fontSize: 13
  },
  rejectBtn: {
    flex: 1,
    minWidth: 100,
    paddingHorizontal: 8,
    backgroundColor: '#FEF2F2',
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#FECACA'
  },
  rejectBtnText: {
    color: '#DC2626',
    fontWeight: '700',
    fontSize: 13
  },
  waitingChip: {
    flex: 1.5,
    minWidth: 140,
    paddingHorizontal: 8,
    backgroundColor: '#F4F7F5',
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center'
  },
  waitingChipText: {
    color: '#586B62',
    fontWeight: '600',
    fontSize: 12
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 20
  },
  emptyIcon: {
    fontSize: 44,
    marginBottom: 12
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 6
  },
  emptySubtext: {
    fontSize: 13,
    color: '#94A3B8',
    textAlign: 'center',
    lineHeight: 18
  }
});