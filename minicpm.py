import json
import requests
from io import BytesIO
from PIL import Image
import torch
from transformers import AutoProcessor, AutoModel
import logging
from typing import List, Dict, Any
import time
from datetime import datetime
import os

# Set up logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(levelname)s - %(message)s',
    handlers=[
        logging.FileHandler('food_analysis.log'),
        logging.StreamHandler()
    ]
)
logger = logging.getLogger(__name__)

class EnhancedFoodImageAnalyzer:
    def __init__(self, model_name="openbmb/MiniCPM-Llama3-V-2_5"):
        """
        Initialize the MiniCPM model for food image analysis
        """
        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        logger.info(f"Using device: {self.device}")
        
        try:
            # Load model and processor
            logger.info("Loading model and processor...")
            self.processor = AutoProcessor.from_pretrained(model_name, trust_remote_code=True)
            self.model = AutoModel.from_pretrained(
                model_name, 
                trust_remote_code=True, 
                torch_dtype=torch.float16 if self.device == "cuda" else torch.float32
            ).to(self.device)
            self.model.eval()
            logger.info("Model loaded successfully!")
            
        except Exception as e:
            logger.error(f"Failed to load model: {e}")
            raise

        # Food categories and dietary labels for structured extraction
        self.food_categories = [
            "cafe food", "acai bowl", "noodles", "pastry", "sandwich",
            "salad", "coffee", "tea", "dessert", "breakfast",
            "brunch", "western food", "asian food", "local food",
            "pasta", "pizza", "burger", "sushi", "rice bowl",
            "beverages", "smoothie", "juice", "cake", "bread",
            "ice cream", "waffle", "pancake", "eggs", "toast"
        ]
        
        self.dietary_labels = [
            "halal", "vegetarian", "vegan", "kosher", "gluten-free",
            "dairy-free", "nut-free", "seafood", "pork-free", "beef",
            "chicken", "fish", "egg", "milk", "organic"
        ]

    def load_image_from_url(self, image_url: str) -> Image.Image:
        """
        Load image from URL with enhanced error handling
        """
        try:
            headers = {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
            }
            response = requests.get(image_url, headers=headers, timeout=15)
            response.raise_for_status()
            image = Image.open(BytesIO(response.content))
            return image.convert("RGB")
        except Exception as e:
            logger.error(f"Error loading image from {image_url}: {e}")
            return None

    def create_comprehensive_prompt(self, context_text: str = "") -> str:
        """
        Create a comprehensive prompt for food image analysis
        """
        base_prompt = """
        Analyze this food establishment image comprehensively. Provide a detailed analysis including:

        1. RESTAURANT INFORMATION:
        - All visible restaurant/cafe names, brands, or logos
        - If multiple establishments, list each one clearly with their identifying features
        - Any text, signage, or branding elements

        2. FOOD ITEMS AND BEVERAGES:
        - Describe all visible food items in detail
        - Identify beverages and drinks
        - Note preparation styles, presentation, and ingredients
        - Categorize each item (e.g., cafe food, acai bowl, noodles, pastry, etc.)

        3. DIETARY AND CERTIFICATION LABELS:
        - Identify any halal, vegetarian, vegan, kosher, or other dietary indicators
        - Look for certification marks, labels, or symbols
        - Note any text indicating dietary restrictions or preferences

        4. ESTABLISHMENT TYPE AND AMBIANCE:
        - Type of establishment (cafe, restaurant, bakery, food court, etc.)
        - Ambiance, setting, and interior design
        - Overall atmosphere and style

        5. ADDITIONAL OBSERVATIONS:
        - Pricing information if visible
        - Service style (self-service, table service, etc.)
        - Any unique or notable features

        Context: {context}

        Provide a comprehensive, structured analysis. Be specific and detailed.
        """
        
        return base_prompt.format(context=context_text)

    def analyze_image(self, image_url: str, context_text: str = "") -> Dict[str, Any]:
        """
        Analyze a single food image with comprehensive prompt engineering
        """
        logger.info(f"Analyzing image: {image_url}")
        
        image = self.load_image_from_url(image_url)
        if image is None:
            return {"error": "Failed to load image", "success": False}

        try:
            # Create comprehensive prompt
            prompt = self.create_comprehensive_prompt(context_text)
            
            # Prepare messages for the chat interface
            msgs = [{'role': 'user', 'content': prompt}]
            
            # Use the model's chat interface
            logger.info("Generating analysis...")
            start_time = time.time()
            
            result = model.chat(
                image=image, 
                msgs=msgs, 
                tokenizer=processor.tokenizer, 
                sampling=True,
                temperature=0.1,
                max_new_tokens=1024
            )
            
            processing_time = time.time() - start_time
            logger.info(f"Analysis completed in {processing_time:.2f} seconds")
            
            # Extract structured information
            structured_analysis = self.extract_structured_info(result)
            
            return {
                "image_url": image_url,
                "processing_time_seconds": processing_time,
                "raw_analysis": result,
                "structured_analysis": structured_analysis,
                "success": True
            }
            
        except Exception as e:
            logger.error(f"Analysis failed for {image_url}: {e}")
            return {
                "error": f"Analysis failed: {str(e)}",
                "image_url": image_url,
                "success": False
            }

    def extract_structured_info(self, analysis_text: str) -> Dict[str, Any]:
        """
        Extract structured information from the raw analysis text
        """
        structured_info = {
            "restaurants": [],
            "food_items": [],
            "dietary_info": [],
            "establishment_type": "",
            "food_categories": [],
            "detailed_observations": []
        }
        
        # Simple pattern matching for structured extraction
        lines = analysis_text.split('\n')
        
        for line in lines:
            line = line.strip()
            if not line:
                continue
                
            line_lower = line.lower()
            
            # Extract potential restaurant names (look for patterns)
            if any(keyword in line_lower for keyword in ['restaurant', 'cafe', 'bistro', 'eatery', 'establishment']):
                if len(line) > 5 and not line_lower.startswith(('the ', 'a ', 'and ', 'or ')):
                    structured_info["restaurants"].append(line)
            
            # Extract food categories
            for category in self.food_categories:
                if category in line_lower:
                    if category not in structured_info["food_categories"]:
                        structured_info["food_categories"].append(category)
                    structured_info["food_items"].append(line)
            
            # Extract dietary info
            for label in self.dietary_labels:
                if label in line_lower:
                    if label not in structured_info["dietary_info"]:
                        structured_info["dietary_info"].append(label)
            
            # Collect detailed observations
            if len(line) > 25:
                structured_info["detailed_observations"].append(line)
        
        # Remove duplicates
        structured_info["restaurants"] = list(set(structured_info["restaurants"]))
        structured_info["food_categories"] = list(set(structured_info["food_categories"]))
        structured_info["dietary_info"] = list(set(structured_info["dietary_info"]))
        structured_info["food_items"] = list(set(structured_info["food_items"]))
        
        return structured_info

    def process_batch(self, dataset: List[Dict], max_images: int = 10, output_file: str = "analysis_results.json") -> List[Dict]:
        """
        Process a batch of images with progress tracking and incremental saving
        """
        results = []
        processed_count = 0
        
        for i, post in enumerate(dataset):
            if processed_count >= max_images:
                break
                
            post_id = post.get("id", f"post_{i}")
            context = f"{post.get('title', '')} {post.get('content', '')}".strip()
            
            logger.info(f"Processing post {i+1}/{len(dataset)}: {post_id}")
            
            for j, img in enumerate(post.get("images", [])):
                if processed_count >= max_images:
                    break
                    
                img_url = img.get("src")
                if not img_url:
                    continue
                
                logger.info(f"  Analyzing image {j+1} (total: {processed_count+1}/{max_images})")
                
                # Analyze the image
                analysis = self.analyze_image(img_url, context)
                
                result = {
                    "post_id": post_id,
                    "image_url": img_url,
                    "image_alt": img.get("alt", ""),
                    "post_context": context,
                    "analysis": analysis,
                    "timestamp": datetime.now().isoformat()
                }
                
                results.append(result)
                processed_count += 1
                
                # Save incremental results every 2 images
                if processed_count % 2 == 0:
                    self.save_incremental_results(results, output_file)
                
                # Add delay to avoid rate limiting
                time.sleep(1)
        
        # Final save
        self.save_incremental_results(results, output_file)
        return results

    def save_incremental_results(self, results: List[Dict], output_file: str):
        """
        Save results incrementally to avoid data loss
        """
        try:
            # Create backup of existing file if it exists
            if os.path.exists(output_file):
                backup_file = f"{output_file}.backup.{datetime.now().strftime('%Y%m%d_%H%M%S')}"
                os.rename(output_file, backup_file)
            
            with open(output_file, "w", encoding="utf-8") as out:
                json.dump(results, out, ensure_ascii=False, indent=2)
            
            logger.info(f"Results saved to {output_file} (total: {len(results)} analyses)")
            
        except Exception as e:
            logger.error(f"Failed to save results: {e}")

    def generate_summary_report(self, results: List[Dict], summary_file: str = "analysis_summary.json"):
        """
        Generate a summary report of all analyses
        """
        summary = {
            "total_images_processed": len(results),
            "successful_analyses": sum(1 for r in results if r.get("analysis", {}).get("success", False)),
            "failed_analyses": sum(1 for r in results if not r.get("analysis", {}).get("success", True)),
            "unique_restaurants_identified": set(),
            "food_categories_found": set(),
            "dietary_labels_identified": set(),
            "processing_times": []
        }
        
        for result in results:
            analysis = result.get("analysis", {})
            if analysis.get("success"):
                structured = analysis.get("structured_analysis", {})
                summary["unique_restaurants_identified"].update(structured.get("restaurants", []))
                summary["food_categories_found"].update(structured.get("food_categories", []))
                summary["dietary_labels_identified"].update(structured.get("dietary_info", []))
                summary["processing_times"].append(analysis.get("processing_time_seconds", 0))
        
        # Convert sets to lists for JSON serialization
        summary["unique_restaurants_identified"] = list(summary["unique_restaurants_identified"])
        summary["food_categories_found"] = list(summary["food_categories_found"])
        summary["dietary_labels_identified"] = list(summary["dietary_labels_identified"])
        
        # Calculate average processing time
        if summary["processing_times"]:
            summary["average_processing_time_seconds"] = sum(summary["processing_times"]) / len(summary["processing_times"])
        else:
            summary["average_processing_time_seconds"] = 0
        
        # Save summary
        with open(summary_file, "w", encoding="utf-8") as f:
            json.dump(summary, f, ensure_ascii=False, indent=2)
        
        logger.info(f"Summary report saved to {summary_file}")
        return summary

def main():
    # Initialize analyzer
    analyzer = EnhancedFoodImageAnalyzer()
    
    # Load dataset
    try:
        with open("./data/cdc_lemon8-scraped.json", "r", encoding="utf-8") as f:
            dataset = json.load(f)
        logger.info(f"Loaded dataset with {len(dataset)} posts")
    except Exception as e:
        logger.error(f"Failed to load dataset: {e}")
        return
    
    # Process batch of images (start with 10 as requested)
    results = analyzer.process_batch(dataset, max_images=10, output_file="analysis_results.json")
    
    # Generate summary report
    summary = analyzer.generate_summary_report(results)
    
    # Print final summary
    logger.info("\n" + "="*50)
    logger.info("ANALYSIS COMPLETED SUCCESSFULLY!")
    logger.info("="*50)
    logger.info(f"Total images processed: {summary['total_images_processed']}")
    logger.info(f"Successful analyses: {summary['successful_analyses']}")
    logger.info(f"Failed analyses: {summary['failed_analyses']}")
    logger.info(f"Unique restaurants identified: {len(summary['unique_restaurants_identified'])}")
    logger.info(f"Food categories found: {len(summary['food_categories_found'])}")
    logger.info(f"Dietary labels identified: {len(summary['dietary_labels_identified'])}")
    logger.info(f"Average processing time: {summary['average_processing_time_seconds']:.2f} seconds")
    
    print(f"\n✅ Analysis completed! Check 'analysis_results.json' for detailed results.")
    print(f"📊 Summary report: 'analysis_summary.json'")
    print(f"📝 Logs: 'food_analysis.log'")

if __name__ == "__main__":
    # Global model and processor for the chat interface
    MODEL_ID = "openbmb/MiniCPM-Llama3-V-2_5"
    device = "cuda" if torch.cuda.is_available() else "cpu"
    
    logger.info(f"Loading global model: {MODEL_ID}")
    processor = AutoProcessor.from_pretrained(MODEL_ID, trust_remote_code=True)
    model = AutoModel.from_pretrained(MODEL_ID, trust_remote_code=True, torch_dtype=torch.float16).to(device)
    
    main()