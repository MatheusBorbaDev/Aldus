// Shared React Native mocks for the Community component suites (30/11/2026). A closed window draws nothing, as on a device.
module.exports = function communityMocks(React, { navigations, params = () => ({}), palette, context }) {
  const navigate = to => { navigations.push(to); };
  return {
    react: React, 'react/jsx-runtime': require('../.expo/auth-test-tools/node_modules/react/jsx-runtime'),
    'react-native': {
      View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', Image: 'Image', TextInput: 'TextInput', Switch: 'Switch', ActivityIndicator: 'ActivityIndicator',
      Modal: ({ visible = true, children }) => visible ? children : null,
      StyleSheet: { create: x => x, hairlineWidth: 1, absoluteFill: {} }, Platform: { OS: 'android', select: options => options.android ?? options.default }, useWindowDimensions: () => ({ width: 390, height: 844 }),
    },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 28, bottom: 24 }) },
    '@expo/vector-icons': { Ionicons: 'Ionicons' },
    'expo-router': { router: { push: navigate, replace: navigate, dismissTo: navigate, back: () => navigations.push('back'), canGoBack: () => true }, useLocalSearchParams: params },
    '@/src/presentation/contexts/AppThemeContext': { useAppTheme: () => ({ palette: typeof palette === 'function' ? palette() : palette }) },
    './CommunityProvider': { useCommunity: context, useCommunityFocus: () => {}, useCommunityLoad: load => React.useEffect(() => { void load(); }, [load]) },
  };
};
