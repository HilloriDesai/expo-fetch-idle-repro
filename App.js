import { fetch } from 'expo/fetch';
import { useState } from 'react';
import { Button, ScrollView, StyleSheet, Text, View } from 'react-native';

// server/server.mjs: an HTTP/2 server behind a proxy that silently drops a
// connection after it has been idle for 30s (like some load balancers and NATs).
const URL = 'https://localhost:8443/echo';
const IDLE_MS = 45_000;

async function post(label, log) {
  const startedAt = Date.now();
  try {
    const response = await fetch(URL, { method: 'POST', body: JSON.stringify({ label }) });
    await response.text();
    log(`${label}: HTTP ${response.status} after ${Date.now() - startedAt}ms`);
  } catch (error) {
    log(`${label}: failed after ${Date.now() - startedAt}ms: ${error.message}`);
  }
}

export default function App() {
  const [lines, setLines] = useState([]);
  const [isRunning, setIsRunning] = useState(false);

  function log(line) {
    console.log(line);
    setLines((previous) => [...previous, `${new Date().toISOString().slice(11, 23)} ${line}`]);
  }

  async function handleRun() {
    setIsRunning(true);
    await post('POST 1', log);
    log(`idle ${IDLE_MS / 1000}s`);
    await new Promise((resolve) => setTimeout(resolve, IDLE_MS));
    await post('POST 2', log);
    await post('POST 3', log);
    setIsRunning(false);
  }

  return (
    <View style={styles.container}>
      <Button title="POST, idle 45s, POST, POST" onPress={handleRun} disabled={isRunning} />
      <ScrollView style={styles.log}>
        {lines.map((line, index) => (
          <Text key={index} testID={`line-${index}`} style={styles.line}>
            {line}
          </Text>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, paddingTop: 80, paddingHorizontal: 16, backgroundColor: '#fff' },
  log: { marginTop: 16 },
  line: { fontFamily: 'Menlo', fontSize: 12, marginBottom: 4 },
});
