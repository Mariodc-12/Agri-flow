import React from 'react';
import {
  Image,
  ImageBackground,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import BrandLogo from '../components/BrandLogo';

interface WelcomeScreenProps {
  onLoginPress: () => void;
  onRegisterPress: () => void;
}

const HERO_IMAGE = 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?auto=format&fit=crop&w=1500&q=85';

const FEATURES = [
  {
    title: 'Fresh produce',
    description: 'Discover fruits, vegetables, grains and more from growers.',
    image: 'https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=700&q=80',
  },
  {
    title: 'Farm machinery',
    description: 'Find tractors, harvesters and equipment for your next job.',
    image: 'https://upload.wikimedia.org/wikipedia/commons/4/4b/Farm_tractor.jpg',
  },
  {
    title: 'A wider market',
    description: 'Help your harvest reach more buyers across Nigeria.',
    image: 'https://images.unsplash.com/photo-1499529112087-3cb3b73cec95?auto=format&fit=crop&w=700&q=80',
  },
];

const STEPS = [
  { number: '01', title: 'Create your account', description: 'Join as a farmer, buyer or agricultural service provider.' },
  { number: '02', title: 'Find your opportunity', description: 'Explore produce, connect with growers or find equipment.' },
  { number: '03', title: 'Make the connection', description: 'Reach the right people and move your agricultural goals forward.' },
];

export default function WelcomeScreen({ onLoginPress, onRegisterPress }: WelcomeScreenProps) {
  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#F7FAF7" />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <View style={styles.header}>
          <BrandLogo />
          <TouchableOpacity onPress={onLoginPress} style={styles.headerLogin} accessibilityRole="button">
            <Text style={styles.headerLoginText}>Log in</Text>
          </TouchableOpacity>
        </View>

        <ImageBackground source={{ uri: HERO_IMAGE }} style={styles.hero} imageStyle={styles.heroImage}>
          <View style={styles.heroShade} />
          <View style={styles.heroContent}>
            <View style={styles.eyebrowPill}>
              <View style={styles.eyebrowDot} />
              <Text style={styles.eyebrow}>AGRICULTURE, CONNECTED</Text>
            </View>
            <Text style={styles.heroTitle}>Growing connections.{'\n'}Moving agriculture forward.</Text>
            <Text style={styles.heroDescription}>
              A smarter marketplace connecting farmers, buyers and agricultural service providers across Nigeria.
            </Text>
            <TouchableOpacity style={styles.primaryButton} onPress={onRegisterPress} accessibilityRole="button">
              <Text style={styles.primaryButtonText}>Get started</Text>
              <Text style={styles.buttonArrow}>→</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.secondaryButton} onPress={onLoginPress} accessibilityRole="button">
              <Text style={styles.secondaryButtonText}>I already have an account</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.heroFoot}>
            <View style={styles.heroFootLine} />
            <Text style={styles.heroFootText}>BUILT FOR THE PEOPLE WHO FEED US</Text>
          </View>
        </ImageBackground>

        <View style={styles.introSection}>
          <Text style={styles.sectionEyebrow}>ONE PLATFORM. MORE POSSIBILITIES.</Text>
          <Text style={styles.sectionTitle}>Everything agriculture, in one place.</Text>
          <Text style={styles.sectionDescription}>
            Whether you grow, buy or provide agricultural services, AgriFlow helps you make the right connections.
          </Text>
        </View>

        <View style={styles.featureList}>
          {FEATURES.map((feature, index) => (
            <View key={feature.title} style={styles.featureCard}>
              <Image source={{ uri: feature.image }} style={styles.featureImage} resizeMode="cover" />
              <View style={styles.featureCopy}>
                <Text style={styles.featureNumber}>0{index + 1}</Text>
                <Text style={styles.featureTitle}>{feature.title}</Text>
                <Text style={styles.featureDescription}>{feature.description}</Text>
              </View>
            </View>
          ))}
        </View>

        <View style={styles.howSection}>
          <Text style={styles.sectionEyebrow}>A SIMPLE WAY TO GET STARTED</Text>
          <Text style={styles.sectionTitle}>Good connections start here.</Text>
          <View style={styles.stepsList}>
            {STEPS.map((step, index) => (
              <View key={step.number} style={styles.stepRow}>
                <View style={styles.stepNumberWrap}>
                  <Text style={styles.stepNumber}>{step.number}</Text>
                </View>
                <View style={styles.stepCopy}>
                  <Text style={styles.stepTitle}>{step.title}</Text>
                  <Text style={styles.stepDescription}>{step.description}</Text>
                </View>
                {index < STEPS.length - 1 ? <View style={styles.stepConnector} /> : null}
              </View>
            ))}
          </View>
        </View>

        <View style={styles.communityCard}>
          <Image
            source={{ uri: 'https://images.unsplash.com/photo-1523348837708-15d4a09cfac2?auto=format&fit=crop&w=1000&q=80' }}
            style={styles.communityImage}
            resizeMode="cover"
          />
          <View style={styles.communityShade} />
          <View style={styles.communityCopy}>
            <Text style={styles.communityEyebrow}>GROW TOGETHER</Text>
            <Text style={styles.communityTitle}>A stronger network for Nigerian agriculture.</Text>
            <Text style={styles.communityDescription}>Bring your work, products and ideas to a marketplace built around making connections.</Text>
          </View>
        </View>

        <View style={styles.bottomCta}>
          <Text style={styles.bottomEyebrow}>YOUR NEXT OPPORTUNITY STARTS HERE</Text>
          <Text style={styles.bottomTitle}>Be part of a better-connected agricultural community.</Text>
          <TouchableOpacity style={styles.bottomButton} onPress={onRegisterPress} accessibilityRole="button">
            <Text style={styles.bottomButtonText}>Join AgriFlow</Text>
            <Text style={styles.bottomArrow}>→</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={onLoginPress} style={styles.bottomLogin}>
            <Text style={styles.bottomLoginText}>Already a member? <Text style={styles.bottomLoginStrong}>Log in</Text></Text>
          </TouchableOpacity>
        </View>

        <View style={styles.footer}>
          <BrandLogo compact />
          <Text style={styles.footerText}>Connecting Nigeria's agricultural community.</Text>
          <Text style={styles.copyright}>© {new Date().getFullYear()} AgriFlow</Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F7FAF7' },
  scrollContent: { paddingBottom: 18 },
  header: {
    minHeight: 76,
    paddingHorizontal: 22,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F7FAF7',
  },
  headerLogin: { paddingHorizontal: 17, paddingVertical: 10, borderRadius: 22, borderWidth: 1, borderColor: '#D4E2D8' },
  headerLoginText: { color: '#236B4C', fontSize: 13, fontWeight: '700' },
  hero: { minHeight: 510, justifyContent: 'flex-end', overflow: 'hidden' },
  heroImage: { resizeMode: 'cover' },
  heroShade: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(8, 29, 19, 0.63)' },
  heroContent: { paddingHorizontal: 25, paddingTop: 64, paddingBottom: 34 },
  eyebrowPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.15)',
    marginBottom: 20,
  },
  eyebrowDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#A7E3B8', marginRight: 8 },
  eyebrow: { color: '#E4F6E8', fontSize: 10, fontWeight: '800', letterSpacing: 1.3 },
  heroTitle: { color: '#FFFFFF', fontSize: 37, lineHeight: 43, fontWeight: '800', letterSpacing: -1.2, maxWidth: 390 },
  heroDescription: { color: '#E4EEE7', fontSize: 15, lineHeight: 23, marginTop: 16, maxWidth: 360 },
  primaryButton: {
    marginTop: 27,
    minHeight: 54,
    borderRadius: 14,
    backgroundColor: '#2F8A55',
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  primaryButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  buttonArrow: { color: '#FFFFFF', fontSize: 23, fontWeight: '500' },
  secondaryButton: { alignSelf: 'center', paddingVertical: 15 },
  secondaryButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  heroFoot: { paddingHorizontal: 25, paddingBottom: 20, flexDirection: 'row', alignItems: 'center' },
  heroFootLine: { width: 24, height: 1, backgroundColor: '#A7E3B8', marginRight: 10 },
  heroFootText: { color: '#E4F6E8', fontSize: 9, fontWeight: '700', letterSpacing: 1.1 },
  introSection: { paddingHorizontal: 24, paddingTop: 39, paddingBottom: 20 },
  sectionEyebrow: { color: '#39845A', fontSize: 10, fontWeight: '800', letterSpacing: 1.2, marginBottom: 10 },
  sectionTitle: { color: '#153B29', fontSize: 27, lineHeight: 33, fontWeight: '800', letterSpacing: -0.7 },
  sectionDescription: { color: '#64756B', fontSize: 14, lineHeight: 22, marginTop: 10 },
  featureList: { paddingHorizontal: 20, gap: 13 },
  featureCard: {
    flexDirection: 'row',
    minHeight: 125,
    padding: 10,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E6EEE8',
  },
  featureImage: { width: 112, minHeight: 105, borderRadius: 12, backgroundColor: '#E6EEE8' },
  featureCopy: { flex: 1, paddingLeft: 14, paddingVertical: 5, justifyContent: 'center' },
  featureNumber: { color: '#62A477', fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 5 },
  featureTitle: { color: '#183D2A', fontSize: 16, fontWeight: '800' },
  featureDescription: { color: '#68796F', fontSize: 12, lineHeight: 18, marginTop: 5 },
  howSection: { paddingHorizontal: 24, paddingTop: 42, paddingBottom: 8 },
  stepsList: { marginTop: 23 },
  stepRow: { minHeight: 83, flexDirection: 'row', alignItems: 'flex-start', position: 'relative' },
  stepNumberWrap: {
    width: 43, height: 43, borderRadius: 14, backgroundColor: '#E3F0E6',
    alignItems: 'center', justifyContent: 'center', marginRight: 15,
  },
  stepNumber: { color: '#236B4C', fontSize: 12, fontWeight: '800' },
  stepCopy: { flex: 1, paddingTop: 2 },
  stepTitle: { color: '#183D2A', fontSize: 15, fontWeight: '800' },
  stepDescription: { color: '#68796F', fontSize: 12, lineHeight: 18, marginTop: 5 },
  stepConnector: { position: 'absolute', left: 21, top: 46, width: 1, height: 30, backgroundColor: '#C8DDCE' },
  communityCard: { marginHorizontal: 20, marginTop: 23, minHeight: 245, borderRadius: 19, overflow: 'hidden', justifyContent: 'flex-end' },
  communityImage: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  communityShade: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(8, 29, 19, 0.58)' },
  communityCopy: { padding: 22 },
  communityEyebrow: { color: '#BDE8C7', fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  communityTitle: { color: '#FFFFFF', fontSize: 23, lineHeight: 29, fontWeight: '800', marginTop: 9 },
  communityDescription: { color: '#E4EEE7', fontSize: 13, lineHeight: 20, marginTop: 8 },
  bottomCta: { marginHorizontal: 20, marginTop: 36, padding: 23, borderRadius: 20, backgroundColor: '#EAF4EC' },
  bottomEyebrow: { color: '#39845A', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  bottomTitle: { color: '#153B29', fontSize: 24, lineHeight: 30, fontWeight: '800', marginTop: 11 },
  bottomButton: {
    marginTop: 21,
    backgroundColor: '#236B4C',
    minHeight: 52,
    borderRadius: 13,
    paddingHorizontal: 17,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bottomButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  bottomArrow: { color: '#FFFFFF', fontSize: 21 },
  bottomLogin: { alignItems: 'center', paddingTop: 16 },
  bottomLoginText: { color: '#63766A', fontSize: 12 },
  bottomLoginStrong: { color: '#236B4C', fontWeight: '800' },
  footer: { alignItems: 'center', paddingTop: 30, paddingBottom: 10 },
  footerText: { color: '#7A8A80', fontSize: 11, marginTop: 8 },
  copyright: { color: '#A0ADA4', fontSize: 10, marginTop: 12 },
});
