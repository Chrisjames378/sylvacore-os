/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ErrorBoundary } from "./components/ErrorBoundary";
import SylvaCoreUnifiedApp from "./SylvaCoreUnifiedApp";

export default function App() {
  return (
    <ErrorBoundary>
      <SylvaCoreUnifiedApp />
    </ErrorBoundary>
  );
}
