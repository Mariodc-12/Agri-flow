import React, { useState, useEffect, useRef } from 'react';
import { I18nProvider, useT } from './i18n';
import ErrorBoundary from './components/ErrorBoundary';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  SafeAreaView,
  ActivityIndicator,
  Platform,
  Linking,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import RegisterScreen, { RegisterData } from './screens/RegisterScreen';
import WelcomeScreen from './screens/WelcomeScreen';
import LoginScreen from './screens/LoginScreen';
import ForgotPasswordScreen from './screens/ForgotPasswordScreen';
import ResetPasswordScreen from './screens/ResetPasswordScreen';
import MarketWatch from './screens/MarketWatch';
import MachineryScreen from './screens/MachineryScreen';
import SellCropScreen from './screens/SellCropScreen';
import ProfileScreen from './screens/ProfileScreen';
import DealsScreen from './screens/DealsScreen';
import PricesScreen from './screens/PricesScreen';
import EditProfileScreen from './screens/EditProfileScreen';
import BookingsScreen from './screens/BookingsScreen';
import RequestsScreen from './screens/RequestsScreen';
import DashboardScreen from './screens/DashboardScreen';
import LegalScreen, { LegalKind } from './screens/LegalScreen';
import NotificationsScreen from './screens/NotificationsScreen';
import KycScreen from './screens/KycScreen';
import { installAuthFetch, loadToken, saveToken, clearToken, setUnauthorizedHandler } from './auth/session';

type ViewState = 'MARKET' | 'MACHINERY' | 'SELL' | 'PROFILE' | 'DEALS' | 'PRICES' | 'EDIT_PROFILE' | 'NOTIFICATIONS' | 'KYC' | 'DASHBOARD' | 'LEGAL' | 'BOOKINGS' | 'REQUESTS';
type AuthView = 'WELCOME' | 'REGISTER' | 'LOGIN' | 'FORGOT' | 'RESET';

interface User {
  id: string;
  name: string;
  location: string;
  phone: string;
  email?: string | null;
  username?: string | null;
  isAdmin?: boolean;
  accountType?: 'BUYER' | 'FARMER' | 'BOTH';
  kycStatus?: string;
  kycNote?: string | null;
  avatarUrl?: string | null;
  bankName?: string | null;
  bankAccountName?: string | null;
  bankAccountNumber?: string | null;
}

const STORAGE_KEY = '@agriflow_user';
const API_URL = process.env.EXPO_PUBLIC_API_URL;

type NavigationIconProps = { kind: 'market' | 'profile'; active: boolean };

function NavigationIcon({ kind, active }: NavigationIconProps) {
  const color = active ? '#236B4C' : '#819087';
  if (kind === 'market') {
    return (
      <View style={styles.marketGlyph} accessibilityElementsHidden>
        <View style={[styles.marketRoof, { borderColor: color }]} />
        <View style={[styles.marketAwning, { backgroundColor: color }]} />
        <View style={[styles.marketBody, { borderColor: color }]}>
          <View style={[styles.marketDoor, { backgroundColor: color }]} />
        </View>
      </View>
    );
  }
  return (
    <View style={styles.profileGlyph} accessibilityElementsHidden>
      <View style={[styles.profileHead, { backgroundColor: color }]} />
      <View style={[styles.profileShoulders, { backgroundColor: color }]} />
    </View>
  );
}

function AppInner() {
  const t = useT();
  const [isReady, setIsReady] = useState(false);
  const [isRegistered, setIsRegistered] = useState(false);
  const [authView, setAuthView] = useState<AuthView>('WELCOME');
  const [resetToken, setResetToken] = useState('');
  const [currentView, setCurrentView] = useState<ViewState>('MARKET');
  const [user, setUser] = useState<User>({ id: '', name: '', location: '', phone: '' });
  const [notifBack, setNotifBack] = useState<ViewState>('PROFILE');
  const [legalKind, setLegalKind] = useState<LegalKind | null>(null);
  const userRef = useRef<User>(user);
  const handleLogoutRef = useRef<() => void>(() => {});

  // 1. Restore persistent session on launch, then refresh from the server
  useEffect(() => {
    installAuthFetch();
    setUnauthorizedHandler(() => {
      handleLogoutRef.current();
    });
    const checkLogin = async () => {
      try {
        const initialUrl = await Linking.getInitialURL();
        const resetMatch = initialUrl?.startsWith('agriflow://reset-password')
          ? initialUrl.match(/[?&]token=([^&]+)/)
          : null;
        if (resetMatch?.[1]) {
          setResetToken(decodeURIComponent(resetMatch[1]));
          setAuthView('RESET');
          await clearToken();
          await AsyncStorage.removeItem(STORAGE_KEY);
          return;
        }
        const token = await loadToken();
        const savedUser = await AsyncStorage.getItem(STORAGE_KEY);
        if (token && savedUser) {
          const parsedUser: User = JSON.parse(savedUser);
          if (parsedUser.id && parsedUser.phone) {
            setUser(parsedUser);
            setIsRegistered(true);
            // Back from Paystack/Flutterwave checkout (web): ask the server to confirm, then show Deals.
            if (Platform.OS === 'web' && typeof window !== 'undefined') {
              const q = new URLSearchParams(window.location.search);
              const ref = q.get('reference') || q.get('tx_ref');
              if (ref && /^AGF-[A-F0-9]+$/.test(ref)) {
                window.history.replaceState({}, '', window.location.pathname);
                setCurrentView('DEALS');
                fetch(`${API_URL}/payments/verify/${encodeURIComponent(ref)}`, { method: 'POST' })
                  .then((r) => (r.ok ? r.json() : null))
                  .then((d) => { if (d?.kind === 'BOOKING') setCurrentView('BOOKINGS'); })
                  .catch(() => {});
              }
            }
            // Refresh KYC status / profile in the background
            fetch(`${API_URL}/farmer/${parsedUser.id}`)
              .then((r) => (r.ok ? r.json() : null))
              .then((f) => f && updateUser(pickUser(f)))
              .catch(() => {});
          }
        } else if (savedUser) {
          // Old phone-only session without a token: force a fresh login.
          await AsyncStorage.removeItem(STORAGE_KEY);
          setAuthView('LOGIN');
        }
      } catch (e) {
        console.error('Storage error:', e);
      } finally {
        setIsReady(true);
      }
    };
    checkLogin();
  }, []);

  useEffect(() => {
    const handleResetLink = (url: string) => {
      if (!url.startsWith('agriflow://reset-password')) return;
      const match = url.match(/[?&]token=([^&]+)/);
      if (!match?.[1]) return;
      setResetToken(decodeURIComponent(match[1]));
      setAuthView('RESET');
      setIsRegistered(false);
      void clearToken();
      void AsyncStorage.removeItem(STORAGE_KEY);
    };
    const subscription = Linking.addEventListener('url', event => handleResetLink(event.url));
    return () => subscription.remove();
  }, []);

  const pickUser = (d: any): Partial<User> => ({
    id: d.id,
    name: d.name,
    location: d.location,
    phone: d.phone,
    email: d.email ?? null,
    username: d.username ?? null,
    isAdmin: d.isAdmin ?? false,
    accountType: d.accountType ?? 'FARMER',
    kycStatus: d.kycStatus ?? 'UNVERIFIED',
    kycNote: d.kycNote ?? null,
    avatarUrl: d.avatarUrl ?? null,
    bankName: d.bankName ?? null,
    bankAccountName: d.bankAccountName ?? null,
    bankAccountNumber: d.bankAccountNumber ?? null,
  });

  const updateUser = async (fields: Partial<User>) => {
    const next = { ...userRef.current, ...fields } as User;
    userRef.current = next;
    setUser(next);
    try {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {}
  };

  const errorMessage = (data: any, fallback: string) =>
    typeof data?.message === 'string'
      ? data.message
      : Array.isArray(data?.message)
        ? data.message.join(', ')
        : fallback;

  const startSession = async (data: any) => {
    if (!data?.token || !data?.user?.id) {
      alert('Server returned unexpected data. Please try again.');
      return;
    }
    await saveToken(data.token);
    const u = pickUser(data.user) as User;
    userRef.current = u;
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(u));
    setUser(u);
    setCurrentView('MARKET');
    setIsRegistered(true);
  };

  // 2. Registration
  const handleRegister = async (form: RegisterData) => {
    try {
      const response = await fetch(`${API_URL}/farmer/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok) {
        alert(errorMessage(data, 'Something went wrong during registration.'));
        return;
      }
      await startSession(data);
    } catch (error) {
      console.error('Network error during registration:', error);
      alert('Network Error: Could not reach the server. It may be waking up; try again in a moment.');
    }
  };

  // 3. Login with email/username + password
  const handleLogin = async (identifier: string, password: string) => {
    try {
      const response = await fetch(`${API_URL}/farmer/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password }),
      });
      const data = await response.json();
      if (!response.ok) {
        alert(errorMessage(data, 'Unable to log in.'));
        return;
      }
      await startSession(data);
    } catch (error) {
      console.error('Network error during login:', error);
      alert('Network Error: Could not reach the server. It may be waking up; try again in a moment.');
    }
  };

  // 4. Logout
  const handleLogout = async () => {
    try {
      await AsyncStorage.removeItem(STORAGE_KEY);
      await clearToken();
    } catch (e) {
      console.error('Logout storage error:', e);
    } finally {
      setIsRegistered(false);
      const empty = { id: '', name: '', location: '', phone: '' };
      userRef.current = empty;
      setUser(empty);
      setCurrentView('MARKET');
      setAuthView('WELCOME');
    }
  };
  handleLogoutRef.current = handleLogout;

  if (!isReady) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#16A34A" />
      </View>
    );
  }

  if (!isRegistered) {
    if (authView === 'WELCOME') {
      return <WelcomeScreen onLoginPress={() => setAuthView('LOGIN')} onRegisterPress={() => setAuthView('REGISTER')} />;
    }
    if (legalKind) {
      return <LegalScreen kind={legalKind} signedIn={false} onBack={() => setLegalKind(null)} />;
    }
    if (authView === 'FORGOT') {
      return <ForgotPasswordScreen onBack={() => setAuthView('LOGIN')} />;
    }
    if (authView === 'RESET') {
      return <ResetPasswordScreen token={resetToken} onComplete={() => { setResetToken(''); setAuthView('LOGIN'); }} />;
    }
    if (authView === 'LOGIN') {
      return (
        <LoginScreen
          onLoginSuccess={handleLogin}
          onRegisterPress={() => setAuthView('REGISTER')}
          onForgotPasswordPress={() => setAuthView('FORGOT')}
          onWelcomePress={() => setAuthView('WELCOME')}
        />
      );
    }
    return (
      <RegisterScreen
        onRegisterSuccess={handleRegister}
        onLoginPress={() => setAuthView('LOGIN')}
        onWelcomePress={() => setAuthView('WELCOME')}
        onOpenLegal={(k) => setLegalKind(k)}
      />
    );
  }

  const renderScreen = () => {
    switch (currentView) {
      case 'MARKET':
        return <MarketWatch user={user} onViewPrices={() => setCurrentView('PRICES')} onOpenRequests={() => setCurrentView('REQUESTS')} onOpenNotifications={() => { setNotifBack('MARKET'); setCurrentView('NOTIFICATIONS'); }} />;
      case 'MACHINERY':
        return <MachineryScreen user={user} onOpenBookings={() => setCurrentView('BOOKINGS')} />;
      case 'PRICES':
        return <PricesScreen user={user} onBack={() => setCurrentView('MARKET')} />;
      case 'SELL':
        return (
          <SellCropScreen
            user={user}
            onSuccess={() => setCurrentView('MARKET')}
            onCancel={() => setCurrentView('MARKET')}
            onVerify={() => setCurrentView('KYC')}
          />
        );
      case 'PROFILE':
        return (
          <ProfileScreen
            user={user}
            onLogout={handleLogout}
            onOpenEditProfile={() => setCurrentView('EDIT_PROFILE')}
            onOpenNotifications={() => { setNotifBack('PROFILE'); setCurrentView('NOTIFICATIONS'); }}
            onOpenKyc={() => setCurrentView('KYC')}
            onOpenDashboard={() => setCurrentView('DASHBOARD')}
            onOpenLegal={(k) => { setLegalKind(k); setCurrentView('LEGAL'); }}
          />
        );
      case 'DEALS':
        return <DealsScreen user={user} />;
      case 'REQUESTS':
        return <RequestsScreen user={user} onBack={() => setCurrentView('MARKET')} />;
      case 'BOOKINGS':
        return <BookingsScreen user={user} onBack={() => setCurrentView('MACHINERY')} />;
      case 'DASHBOARD':
        return <DashboardScreen onBack={() => setCurrentView('PROFILE')} />;
      case 'LEGAL':
        return <LegalScreen kind={legalKind ?? 'help'} signedIn onBack={() => setCurrentView('PROFILE')} />;
      case 'KYC':
        return <KycScreen user={user} onBack={() => setCurrentView('PROFILE')} onUpdated={(f) => updateUser(f)} />;
      case 'EDIT_PROFILE':
        return (
          <EditProfileScreen
            user={user}
            onAvatarChanged={(url) => updateUser({ avatarUrl: url })}
            onBankChanged={(u) => updateUser({ bankName: u.bankName, bankAccountName: u.bankAccountName, bankAccountNumber: u.bankAccountNumber })}
            onCancel={() => setCurrentView('PROFILE')}
            onSaved={async (updated) => {
              await updateUser(updated);
              setCurrentView('PROFILE');
            }}
          />
        );
      case 'NOTIFICATIONS':
        return <NotificationsScreen user={user} onBack={() => setCurrentView(notifBack)} />;
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={{ flex: 1 }}>{renderScreen()}</View>

      {/* Primary navigation */}
      <View style={styles.navBar}>
        <TouchableOpacity style={styles.navItem} onPress={() => setCurrentView('MARKET')} accessibilityRole="button" accessibilityLabel="Market">
          <NavigationIcon kind="market" active={currentView === 'MARKET'} />
          <Text style={[styles.navText, currentView === 'MARKET' && styles.activeText]}>{t('Market')}</Text>
          {currentView === 'MARKET' && <View style={styles.activeDot} />}
        </TouchableOpacity>

        <TouchableOpacity style={styles.navItem} onPress={() => setCurrentView('DEALS')} accessibilityRole="button" accessibilityLabel="Deals">
          <Text style={[styles.navIcon, currentView === 'DEALS' && styles.activeNav]}>⇄</Text>
          <Text style={[styles.navText, currentView === 'DEALS' && styles.activeText]}>{t('Deals')}</Text>
          {currentView === 'DEALS' && <View style={styles.activeDot} />}
        </TouchableOpacity>

        {user.accountType !== 'BUYER' && <TouchableOpacity style={styles.navItem} onPress={() => setCurrentView('SELL')} accessibilityRole="button" accessibilityLabel="Sell">
          <View style={[styles.sellButtonContainer, currentView === 'SELL' && styles.sellButtonActive]}>
            <Text style={styles.sellButtonIcon}>+</Text>
          </View>
          <Text style={[styles.navText, currentView === 'SELL' && styles.activeText]}>{t('Sell')}</Text>
        </TouchableOpacity>}

        <TouchableOpacity style={styles.navItem} onPress={() => setCurrentView('MACHINERY')} accessibilityRole="button" accessibilityLabel="Machinery">
          <Text style={[styles.navIcon, currentView === 'MACHINERY' && styles.activeNav]}>⚙</Text>
          <Text style={[styles.navText, currentView === 'MACHINERY' && styles.activeText]}>{t('Machinery')}</Text>
          {currentView === 'MACHINERY' && <View style={styles.activeDot} />}
        </TouchableOpacity>

        <TouchableOpacity style={styles.navItem} onPress={() => setCurrentView('PROFILE')} accessibilityRole="button" accessibilityLabel="Profile">
          <NavigationIcon kind="profile" active={currentView === 'PROFILE'} />
          <Text style={[styles.navText, currentView === 'PROFILE' && styles.activeText]}>{t('Profile')}</Text>
          {currentView === 'PROFILE' && <View style={styles.activeDot} />}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F0FDF4',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F0FDF4',
  },
  navBar: {
    flexDirection: 'row',
    height: 76,
    backgroundColor: '#ffffff',
    borderTopWidth: 0.5,
    borderTopColor: '#DCE6E0',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingBottom: 8,
  },
  navItem: {
    alignItems: 'center',
    minWidth: 48,
    flex: 1,
  },
  navIcon: {
    fontSize: 20,
    opacity: 0.35,
  },
  activeNav: {
    opacity: 1,
  },
  marketGlyph: { width: 26, height: 24, alignItems: 'center', justifyContent: 'flex-end' },
  marketRoof: { width: 22, height: 7, borderWidth: 1.8, borderBottomWidth: 0, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  marketAwning: { width: 24, height: 5, borderRadius: 2, marginTop: -1 },
  marketBody: { width: 19, height: 10, borderWidth: 1.8, borderTopWidth: 0, alignItems: 'center', justifyContent: 'flex-end' },
  marketDoor: { width: 4, height: 7, borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  profileGlyph: { width: 26, height: 24, alignItems: 'center', justifyContent: 'center' },
  profileHead: { width: 8, height: 8, borderRadius: 4 },
  profileShoulders: { width: 19, height: 10, borderTopLeftRadius: 10, borderTopRightRadius: 10, marginTop: 2 },

  navText: {
    fontSize: 10,
    fontWeight: '500',
    color: '#65776E',
    marginTop: 3,
  },
  activeText: {
    color: '#236B4C',
    fontWeight: '600',
  },
  activeDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#236B4C',
    marginTop: 3,
  },
  sellButtonContainer: {
    backgroundColor: '#16A34A',
    width: 52,
    height: 52,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: -20,
    borderWidth: 3,
    borderColor: '#F0FDF4',
    ...Platform.select({
      native: {
        shadowColor: '#16A34A',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.35,
        shadowRadius: 8,
        elevation: 10,
      },
      web: {
        // @ts-ignore
        boxShadow: '0px 6px 16px rgba(22, 163, 74, 0.4)',
      },
    }),
  },
  sellButtonActive: {
    backgroundColor: '#15803D',
  },
  sellButtonIcon: {
    color: '#ffffff',
    fontSize: 28,
    fontWeight: '300',
    lineHeight: 32,
  },
});

export default function App() {
  return (
    <ErrorBoundary>
      <I18nProvider>
        <AppInner />
      </I18nProvider>
    </ErrorBoundary>
  );
}
