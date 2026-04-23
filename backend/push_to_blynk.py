"""
Module to Push ML Results to Blynk IoT Platform
Sends forecast and predictions to Blynk virtual pins
"""

import requests
import json
import logging
from datetime import datetime

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class BlynkPusher:
    def __init__(self, auth_token, blynk_url="https://blynk.cloud/external/api"):
        """
        Initialize Blynk data pusher
        
        Args:
            auth_token: Blynk authentication token
            blynk_url: Blynk API URL
        """
        self.auth_token = auth_token
        self.blynk_url = blynk_url
    
    def push_temperature_forecast(self, temperature, pin="V1"):
        """
        Push temperature forecast to Blynk
        
        Args:
            temperature: Temperature value to push
            pin: Virtual pin (default: V1)
            
        Returns:
            bool: Success status
        """
        try:
            url = f"{self.blynk_url}/update?token={self.auth_token}&pin={pin}&value={temperature}"
            response = requests.get(url)
            response.raise_for_status()
            logger.info(f"Temperature {temperature} pushed to pin {pin}")
            return True
        except requests.exceptions.RequestException as e:
            logger.error(f"Error pushing to Blynk: {e}")
            return False
    
    def push_rain_prediction(self, rain_probability, pin="V2"):
        """
        Push rain prediction to Blynk
        
        Args:
            rain_probability: Rain probability (0-100%)
            pin: Virtual pin (default: V2)
            
        Returns:
            bool: Success status
        """
        try:
            url = f"{self.blynk_url}/update?token={self.auth_token}&pin={pin}&value={rain_probability}"
            response = requests.get(url)
            response.raise_for_status()
            logger.info(f"Rain prediction {rain_probability}% pushed to pin {pin}")
            return True
        except requests.exceptions.RequestException as e:
            logger.error(f"Error pushing rain prediction to Blynk: {e}")
            return False
    
    def push_summary(self, summary_data):
        """
        Push comprehensive summary to Blynk
        
        Args:
            summary_data: Dictionary with forecast summary
            
        Returns:
            bool: Success status
        """
        try:
            url = f"{self.blynk_url}/update?token={self.auth_token}&pin=V0&value={json.dumps(summary_data)}"
            response = requests.get(url)
            response.raise_for_status()
            logger.info("Summary pushed to Blynk")
            return True
        except requests.exceptions.RequestException as e:
            logger.error(f"Error pushing summary to Blynk: {e}")
            return False


if __name__ == "__main__":
    pusher = BlynkPusher("AL6M9IRtUywaW0JDvbRTzUPoLspP1cRG")
    pusher.push_temperature_forecast(25.5)
    pusher.push_rain_prediction(45)
