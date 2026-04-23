"""
Blynk Data Collector Module
Fetches weather data from Blynk IoT platform
"""

import requests
import os
from datetime import datetime
import logging

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class BlynkFetcher:
    def __init__(self, auth_token, blynk_url="https://blynk.cloud/external/api"):
        """
        Initialize Blynk data fetcher
        
        Args:
            auth_token: Blynk authentication token
            blynk_url: Blynk API URL
        """
        self.auth_token = auth_token
        self.blynk_url = blynk_url
        # Pin mapping is configurable to match any Blynk template setup.
        self.pin_map = {
            "temperature": int(os.environ.get("BLYNK_PIN_TEMPERATURE", 0)),
            "humidity": int(os.environ.get("BLYNK_PIN_HUMIDITY", 1)),
            "pressure": int(os.environ.get("BLYNK_PIN_PRESSURE", 4)),
            "rain": int(os.environ.get("BLYNK_PIN_RAIN", 2)),
        }
    
    def fetch_weather_data(self, pin_name):
        """
        Fetch weather data from a named Blynk pin
        
        Args:
            pin_name: Name of the sensor pin (e.g., "temperature")
            
        Returns:
            float: Sensor value or None if an error occurs
        """
        pin = self.pin_map.get(pin_name)
        if pin is None:
            logger.error(f"Invalid pin name: {pin_name}")
            return None
            
        try:
            url = f"{self.blynk_url}/get?token={self.auth_token}&pin=V{pin}"
            response = requests.get(url)
            response.raise_for_status()
            
            # Handle both list and single value responses from Blynk
            value = response.json()
            if isinstance(value, list):
                # If it's a list, take the first item
                return float(value[0])
            else:
                # If it's a single value, just use it
                return float(value)

        except (requests.exceptions.RequestException, ValueError, IndexError) as e:
            logger.error(f"Error fetching data for pin '{pin_name}' from Blynk: {e}")
            return None
    
    def get_all_sensor_data(self):
        """
        Fetch all sensor data from Blynk
        
        Returns:
            dict: All sensor data with timestamp, or None if any sensor fails
        """
        data = {
            "timestamp": datetime.now().isoformat(),
            "temperature": self.fetch_weather_data("temperature"),
            "humidity": self.fetch_weather_data("humidity"),
            "pressure": self.fetch_weather_data("pressure"),
            "rain": self.fetch_weather_data("rain")
        }
        
        # If any sensor value is None, the fetch failed
        if any(value is None for value in data.values()):
            return None
            
        return data


if __name__ == "__main__":
    # Example usage
    fetcher = BlynkFetcher("YOUR_BLYNK_AUTH_TOKEN") # Replace with your token
    sensor_data = fetcher.get_all_sensor_data()
    if sensor_data:
        print("Successfully fetched sensor data:")
        print(sensor_data)
    else:
        print("Failed to fetch sensor data.")
