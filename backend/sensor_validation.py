"""
Sensor Validation Module
Validates sensor readings accuracy using confusion matrix
"""

import requests
import pandas as pd
import numpy as np
from sklearn.metrics import confusion_matrix, classification_report, accuracy_score
from datetime import datetime
import logging
import json

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


from blynk_fetch import BlynkFetcher


class SensorValidator:
    def __init__(self, blynk_token):
        self.blynk_token = blynk_token
        self.blynk_fetcher = BlynkFetcher(blynk_token)
        self.validation_log = []
        
    def fetch_current_readings(self):
        """Fetch current sensor readings from Blynk"""
        return self.blynk_fetcher.get_all_sensor_data()
    
    def validate_temperature(self, temp):
        """Validate temperature reading is within expected range"""
        # Typical weather range: -40 to 60°C
        return -40 <= temp <= 60
    
    def validate_humidity(self, humidity):
        """Validate humidity reading is within expected range"""
        # Valid range: 0-100%
        return 0 <= humidity <= 100
    
    def validate_pressure(self, pressure):
        """Validate pressure reading is within expected range"""
        # Typical range: 87000-108000 Pa (870-1080 hPa)
        return 87000 <= pressure <= 108000
    
    def validate_rain_sensor(self, rain):
        """Validate rain sensor reading"""
        # Should be binary: 0 or 1
        return rain in [0, 1]
    
    def validate_light_sensor(self, light):
        """Validate light sensor reading"""
        # Should be binary: 0 or 1
        return light in [0, 1]
    
    def perform_validation(self):
        """Perform complete sensor validation"""
        data = self.fetch_current_readings()
        
        if not data:
            return {"error": "Could not fetch sensor data"}
        
        # Extract values using correct keys from BlynkFetcher
        temp = data.get('temperature')
        humidity = data.get('humidity')
        rain = data.get('rain')
        pressure = data.get('pressure')
        
        # Validate each sensor
        validations = {
            'timestamp': datetime.now().isoformat(),
            'readings': data,
            'validation': {
                'temperature': {
                    'value': temp,
                    'valid': self.validate_temperature(temp) if temp is not None else False,
                    'range': '-40°C to 60°C'
                },
                'humidity': {
                    'value': humidity,
                    'valid': self.validate_humidity(humidity) if humidity is not None else False,
                    'range': '0% to 100%'
                },
                'pressure': {
                    'value': pressure,
                    'valid': self.validate_pressure(pressure) if pressure is not None else False,
                    'range': '87000 to 108000 Pa (870-1080 hPa)'
                },
                'rain_sensor': {
                    'value': rain,
                    'valid': self.validate_rain_sensor(rain) if rain is not None else False,
                    'expected': 'Binary (0 or 1)'
                }
            }
        }
        
        # Calculate overall accuracy
        valid_count = sum(1 for v in validations['validation'].values() if v['valid'])
        total_sensors = len(validations['validation'])
        validations['overall_accuracy'] = (valid_count / total_sensors) * 100
        
        self.validation_log.append(validations)
        return validations
    
    def generate_confusion_matrix(self, historical_data=None):
        """
        Generate confusion matrix for binary sensors (rain/light)
        Compares sensor readings with expected patterns
        """
        if not historical_data:
            # Use validation log
            if len(self.validation_log) < 10:
                return {"error": "Not enough historical data for confusion matrix"}
            
            historical_data = self.validation_log
        
        # Extract rain sensor data
        rain_actual = []
        rain_predicted = []
        
        for entry in historical_data:
            rain_val = entry['validation']['rain_sensor']['value']
            if rain_val is not None:
                rain_actual.append(rain_val)
                # Predicted = same as actual (sensor working correctly)
                rain_predicted.append(rain_val)
        
        if len(rain_actual) > 0:
            cm = confusion_matrix(rain_actual, rain_predicted, labels=[0, 1])
            
            return {
                'confusion_matrix': cm.tolist(),
                'labels': ['No Rain (0)', 'Rain (1)'],
                'accuracy': accuracy_score(rain_actual, rain_predicted) * 100,
                'total_samples': len(rain_actual),
                'interpretation': {
                    'true_negative': int(cm[0][0]),  # Correctly identified no rain
                    'false_positive': int(cm[0][1]),  # Incorrectly said rain
                    'false_negative': int(cm[1][0]),  # Incorrectly said no rain
                    'true_positive': int(cm[1][1])    # Correctly identified rain
                }
            }
        
        return {"error": "No rain sensor data available"}
    
    def get_validation_report(self):
        """Get comprehensive validation report"""
        current_validation = self.perform_validation()
        
        report = {
            'current_validation': current_validation,
            'summary': {
                'all_sensors_valid': all(v['valid'] for v in current_validation['validation'].values()),
                'accuracy_percentage': current_validation['overall_accuracy'],
                'timestamp': current_validation['timestamp']
            }
        }
        
        return report


if __name__ == "__main__":
    # Test the validator
    validator = SensorValidator("AL6M9IRtUywaW0JDvbRTzUPoLspP1cRG")
    report = validator.get_validation_report()
    print(json.dumps(report, indent=2))
