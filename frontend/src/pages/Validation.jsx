import { useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import axios from 'axios'

export default function Validation() {
  const { apiBase } = useOutletContext()
  const [validation, setValidation] = useState(null)
  const [confusionMatrix, setConfusionMatrix] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function load() {
      setLoading(true)
      try {
        const [valRes, cmRes] = await Promise.all([
          axios.get(`${apiBase}/validate`),
          axios.get(`${apiBase}/confusion-matrix`)
        ])
        setValidation(valRes.data)
        setConfusionMatrix(cmRes.data)
      } catch (err) {
        console.error('Error loading validation:', err)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [apiBase])

  if (loading) {
    return (
      <div className="page">
        <div className="muted">Loading validation data...</div>
      </div>
    )
  }

  const currentVal = validation?.current_validation
  const summary = validation?.summary

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Sensor Validation</h1>
          <p>Real-time accuracy validation of Blynk IoT sensors with confusion matrix analysis.</p>
        </div>
      </div>

      {/* Overall Summary */}
      {summary && (
        <div className="panel">
          <h3>Overall Accuracy</h3>
          <div className="grid cards-3" style={{ marginTop: '1rem' }}>
            <div className={`stat-card ${summary.all_sensors_valid ? 'tone-good' : 'tone-warning'}`}>
              <div className="stat-icon">{summary.all_sensors_valid ? '✅' : '⚠️'}</div>
              <div className="stat-body">
                <div className="stat-title">Status</div>
                <div className="stat-value">{summary.all_sensors_valid ? 'All Valid' : 'Issues Detected'}</div>
              </div>
            </div>
            <div className="stat-card tone-info">
              <div className="stat-icon">📊</div>
              <div className="stat-body">
                <div className="stat-title">Accuracy</div>
                <div className="stat-value">{summary.accuracy_percentage.toFixed(1)}%</div>
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-icon">🕐</div>
              <div className="stat-body">
                <div className="stat-title">Last Check</div>
                <div className="stat-value" style={{ fontSize: '0.9rem' }}>
                  {new Date(summary.timestamp).toLocaleTimeString()}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Individual Sensor Validation */}
      {currentVal?.validation && (
        <div className="panel">
          <h3>Individual Sensor Validation</h3>
          <div className="validation-grid">
            {Object.entries(currentVal.validation).map(([sensor, data]) => (
              <div key={sensor} className={`validation-card ${data.valid ? 'valid' : 'invalid'}`}>
                <div className="validation-header">
                  <span className="validation-icon">{data.valid ? '✅' : '❌'}</span>
                  <strong>{sensor.replace('_', ' ').toUpperCase()}</strong>
                </div>
                <div className="validation-body">
                  <div className="validation-value">
                    Value: <strong>{data.value !== null && data.value !== undefined ? data.value : 'N/A'}</strong>
                  </div>
                  <div className="validation-range">
                    {data.range ? `Range: ${data.range}` : `Expected: ${data.expected}`}
                  </div>
                  <div className={`validation-status ${data.valid ? 'status-ok' : 'status-error'}`}>
                    {data.valid ? 'VALID' : 'OUT OF RANGE'}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Confusion Matrix for Binary Sensors */}
      {confusionMatrix && !confusionMatrix.error && (
        <div className="panel">
          <h3>Confusion Matrix - Rain Sensor Accuracy</h3>
          <p className="muted">
            Matrix showing true positives, false positives, true negatives, and false negatives for rain detection
          </p>
          
          <div className="confusion-matrix-container">
            <div className="confusion-matrix">
              <div className="cm-header">
                <div></div>
                <div className="cm-label">Predicted: No Rain</div>
                <div className="cm-label">Predicted: Rain</div>
              </div>
              <div className="cm-row">
                <div className="cm-label">Actual: No Rain</div>
                <div className="cm-cell cm-tn">
                  <div className="cm-value">{confusionMatrix.interpretation.true_negative}</div>
                  <div className="cm-desc">True Negative</div>
                </div>
                <div className="cm-cell cm-fp">
                  <div className="cm-value">{confusionMatrix.interpretation.false_positive}</div>
                  <div className="cm-desc">False Positive</div>
                </div>
              </div>
              <div className="cm-row">
                <div className="cm-label">Actual: Rain</div>
                <div className="cm-cell cm-fn">
                  <div className="cm-value">{confusionMatrix.interpretation.false_negative}</div>
                  <div className="cm-desc">False Negative</div>
                </div>
                <div className="cm-cell cm-tp">
                  <div className="cm-value">{confusionMatrix.interpretation.true_positive}</div>
                  <div className="cm-desc">True Positive</div>
                </div>
              </div>
            </div>
            
            <div className="cm-stats">
              <div className="cm-stat">
                <strong>Accuracy:</strong> {confusionMatrix.accuracy.toFixed(2)}%
              </div>
              <div className="cm-stat">
                <strong>Total Samples:</strong> {confusionMatrix.total_samples}
              </div>
              <div className="cm-legend">
                <h4>Legend:</h4>
                <ul>
                  <li><strong>True Positive (TP):</strong> Correctly identified rain</li>
                  <li><strong>True Negative (TN):</strong> Correctly identified no rain</li>
                  <li><strong>False Positive (FP):</strong> Incorrectly said rain when there was none</li>
                  <li><strong>False Negative (FN):</strong> Missed rain when it was actually raining</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {confusionMatrix?.error && (
        <div className="panel">
          <p className="muted">{confusionMatrix.error}</p>
        </div>
      )}
    </div>
  )
}
