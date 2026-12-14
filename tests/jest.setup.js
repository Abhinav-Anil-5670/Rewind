import { jest } from '@jest/globals';
import 'react-native-gesture-handler/jestSetup';
import { setUpTests } from 'react-native-reanimated';

jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
setUpTests();
