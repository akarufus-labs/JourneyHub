// Utility functions for Google Maps integration

export interface LocationData {
  coordinates?: { lat: number; lng: number };
  title?: string;
  description?: string;
  imageUrl?: string;
}

// Extract coordinates from various Google Maps URL formats
export async function extractCoordinatesFromMapsUrl(url: string): Promise<{ lat: number; lng: number } | null> {
  if (!url) return null;

  try {
    let finalUrl = url;

    // Check if this is a shortened URL (goo.gl, maps.app.goo.gl, etc.)
    if (url.includes('goo.gl') || url.includes('maps.app.goo.gl')) {
      try {
        // For shortened URLs, we need to follow redirects to get the full URL
        // Since we can't directly follow redirects in browser, we'll try a different approach
        // by using a URL expansion service or handling it server-side
        console.log('Detected shortened Google Maps URL:', url);

        // Try to expand the URL using a public URL expander service
        try {
          const expandResponse = await fetch(`https://unshorten.me/json/${encodeURIComponent(url)}`);
          if (expandResponse.ok) {
            const expandData = await expandResponse.json();
            if (expandData.resolved_url) {
              finalUrl = expandData.resolved_url;
              console.log('Expanded URL:', finalUrl);
            }
          }
        } catch (expandError) {
          console.log('URL expansion service failed:', expandError);
          // If expansion fails, we'll still try to parse the original URL
        }
      } catch (error) {
        console.log('Error handling shortened URL:', error);
      }
    }

    // Handle different Google Maps URL formats
    const urlObj = new URL(finalUrl);

    // Format 1: /maps/place/@lat,lng,zoom
    const placeMatch = finalUrl.match(/@(-?\d+\.?\d*),(-?\d+\.?\d*)/);
    if (placeMatch) {
      return {
        lat: parseFloat(placeMatch[1]),
        lng: parseFloat(placeMatch[2])
      };
    }

    // Format 2: ?q=lat,lng
    const qParam = urlObj.searchParams.get('q');
    if (qParam) {
      const coordMatch = qParam.match(/(-?\d+\.?\d*),(-?\d+\.?\d*)/);
      if (coordMatch) {
        return {
          lat: parseFloat(coordMatch[1]),
          lng: parseFloat(coordMatch[2])
        };
      }
    }

    // Format 3: ll parameter
    const llParam = urlObj.searchParams.get('ll');
    if (llParam) {
      const coords = llParam.split(',');
      if (coords.length === 2) {
        return {
          lat: parseFloat(coords[0]),
          lng: parseFloat(coords[1])
        };
      }
    }

    // Format 4: center parameter
    const centerParam = urlObj.searchParams.get('center');
    if (centerParam) {
      const coords = centerParam.split(',');
      if (coords.length === 2) {
        return {
          lat: parseFloat(coords[0]),
          lng: parseFloat(coords[1])
        };
      }
    }

    // Format 5: Check for coordinates in the path or fragment
    const coordsInPath = finalUrl.match(/[-+]?[0-9]*\.?[0-9]+,[-+]?[0-9]*\.?[0-9]+/);
    if (coordsInPath) {
      const coords = coordsInPath[0].split(',');
      if (coords.length === 2) {
        const lat = parseFloat(coords[0]);
        const lng = parseFloat(coords[1]);
        // Basic validation for coordinate ranges
        if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
          return { lat, lng };
        }
      }
    }

    return null;
  } catch (error) {
    console.error('Error parsing Google Maps URL:', error);
    return null;
  }
}

// Extract image URLs from Google Maps URL
export function extractImagesFromMapsUrl(url: string): string[] {
  const imageUrls: string[] = [];

  try {
    // Try to extract place ID from URL for potential image fetching
    const placeIdMatch = url.match(/place_id:([a-zA-Z0-9_-]+)/);
    const placeMatch = url.match(/place\/([^/]+)/);

    if (placeIdMatch || placeMatch) {
      // Note: Direct Google Maps image extraction would require Google Places API
      // For now, we'll return empty array and rely on location-based image search
      console.log('Found place identifier in URL, could potentially fetch images with Google Places API');
    }

    // Look for any image URLs that might be embedded in the URL
    const imageMatches = url.match(/https?:\/\/[^\s]+\.(jpg|jpeg|png|gif|webp)/gi);
    if (imageMatches) {
      imageUrls.push(...imageMatches);
    }

  } catch (error) {
    console.log('Error extracting images from URL:', error);
  }

  return imageUrls;
}

// Utility function to generate a default location image URL
function generateLocationImageUrl(): string {
  return "https://images.unsplash.com/photo-1504150558240-0b4fd8946624?ixlib=rb-4.0.3&auto=format&fit=crop&w=800&h=500&q=80";
}

// Fetch location data using reverse geocoding
export async function fetchLocationDataFromCoordinates(lat: number, lng: number, extractedImages: string[] = []): Promise<LocationData> {
  try {
    // Try to use a CORS proxy for the Nominatim API
    let response;
    let data;

    try {
      // First try direct request
      response = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
        {
          headers: {
            'User-Agent': 'Journey Planning App'
          }
        }
      );

      if (!response.ok) {
        throw new Error('Direct request failed');
      }

      data = await response.json();
    } catch (error) {
      console.log('Direct Nominatim request failed, trying with CORS proxy:', error);

      // Try with a CORS proxy
      try {
        response = await fetch(
          `https://cors-anywhere.herokuapp.com/https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
          {
            headers: {
              'X-Requested-With': 'XMLHttpRequest'
            }
          }
        );

        if (!response.ok) {
          throw new Error('CORS proxy request failed');
        }

        data = await response.json();
      } catch (proxyError) {
        console.log('CORS proxy also failed:', proxyError);

        // If both fail, return basic data with coordinates only
        return {
          coordinates: { lat, lng },
          title: `Location ${lat.toFixed(4)}, ${lng.toFixed(4)}`,
          description: `Coordinates: ${lat.toFixed(6)}, ${lng.toFixed(6)}`,
          imageUrl: generateLocationImageUrl()
        };
      }
    }

    let title = '';
    let description = '';

    if (data && data.address) {
      // Build title from address components
      const titleParts: string[] = [];
      if (data.address.tourism || data.address.amenity) {
        titleParts.push(data.address.tourism || data.address.amenity);
      }
      if (data.address.village || data.address.town || data.address.city) {
        titleParts.push(data.address.village || data.address.town || data.address.city);
      }

      title = titleParts.join(', ') || data.display_name?.split(',')[0] || '';

      // Build description from address
      const descParts: string[] = [];
      if (data.address.road) descParts.push(data.address.road);
      if (data.address.postcode) descParts.push(data.address.postcode);
      if (data.address.state) descParts.push(data.address.state);
      if (data.address.country) descParts.push(data.address.country);

      description = descParts.join(', ');
    }

    let imageUrl: string | undefined = undefined;

    // Priority order for images:
    // 1. Existing imageUrl, if any
    // 2. Extracted images from Google Maps URL
    // 3. Location-specific image from Unsplash
    // 4. Default fallback image
    imageUrl = undefined;

    // Try to get a location-specific image if we have a title
    if (title) {
      try {
        const imageResponse = await fetch(
          `https://api.unsplash.com/photos/random?query=${encodeURIComponent(title)}&orientation=landscape&client_id=fDCUiAhFeFbVjN7ysLzPL_NLPQsqJko2MHF3Wl6c9aE`
        );

        if (imageResponse.ok) {
          const imageData = await imageResponse.json();
          if (imageData.urls?.regular) {
            imageUrl = imageData.urls.regular;
            console.log('Using Unsplash image for location:', title);
          }
        }
      } catch (error) {
        console.log('Could not fetch image from Unsplash (CORS restriction):', error);
        // Keep the default image
      }
    }

    if (!imageUrl) {
      imageUrl = generateLocationImageUrl();
    }

    return {
      coordinates: { lat, lng },
      title: title || `Location ${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      description: description || `Coordinates: ${lat.toFixed(6)}, ${lng.toFixed(6)}`,
      imageUrl: imageUrl
    };
  } catch (error) {
    console.error('Error fetching location data:', error);
    // Return basic fallback data
    return {
      coordinates: { lat, lng },
      title: `Location ${lat.toFixed(4)}, ${lng.toFixed(4)}`,
      description: `Coordinates: ${lat.toFixed(6)}, ${lng.toFixed(6)}`,
      imageUrl: generateLocationImageUrl()
    };
  }
}

// Main function to extract all location data from Google Maps URL
export async function extractLocationDataFromMapsUrl(url: string): Promise<LocationData | null> {
  try {
    const coordinates = await extractCoordinatesFromMapsUrl(url);

    if (!coordinates) {
      console.error('Could not extract coordinates from URL:', url);
      throw new Error('Unable to extract coordinates from this Google Maps URL. Please try a different URL format or enter coordinates manually.');
    }

    console.log('Extracted coordinates:', coordinates);

    // Extract any images from the Google Maps URL
    const extractedImages = extractImagesFromMapsUrl(url);
    console.log('Extracted images:', extractedImages);

    const locationData = await fetchLocationDataFromCoordinates(coordinates.lat, coordinates.lng, extractedImages);
    console.log('Fetched location data:', locationData);

    return locationData;
  } catch (error) {
    console.error('Error in extractLocationDataFromMapsUrl:', error);
    throw error;
  }
}

// Function to get duration between two locations from Google Maps
export async function getGoogleMapsDuration(
  fromUrl: string | null, 
  toUrl: string | null
): Promise<string | null> {
  if (!fromUrl || !toUrl) return null;

  try {
    // Extract coordinates from both URLs
    const fromCoords = await extractCoordinatesFromMapsUrl(fromUrl);
    const toCoords = await extractCoordinatesFromMapsUrl(toUrl);

    if (!fromCoords || !toCoords) {
      console.log('Could not extract coordinates from one or both URLs');
      return null;
    }

    // For now, we'll use a simple calculation or return a placeholder
    // In a real implementation, you would use Google Maps Distance Matrix API
    // which requires an API key and server-side implementation

    // Calculate rough driving time based on straight-line distance
    // This is a very rough estimate: 1 degree ≈ 111km, average speed 60 km/h
    const latDiff = Math.abs(fromCoords.lat - toCoords.lat);
    const lngDiff = Math.abs(fromCoords.lng - toCoords.lng);
    const roughDistance = Math.sqrt(latDiff * latDiff + lngDiff * lngDiff) * 111; // km
    const estimatedHours = roughDistance / 60; // assuming 60 km/h average

    // Round to 1 decimal place
    const roundedHours = Math.round(estimatedHours * 10) / 10;

    if (roundedHours < 0.1) return "< 0.1h";
    if (roundedHours >= 1) return `${roundedHours}h`;
    return `${Math.round(roundedHours * 60)}min`;

  } catch (error) {
    console.error('Error calculating Google Maps duration:', error);
    return null;
  }
}