"""
Setup script to download pre-trained PlantVillage ONNX disease model,
generate labels.json, and populate treatments.json with English and Malayalam guidance.
"""
import os
import sys
import json
import urllib.request
from pathlib import Path

HERE = Path(__file__).parent
MODELS_DIR = HERE / "models"
KB_DIR = HERE / "kb"
MODEL_PATH = MODELS_DIR / "disease.onnx"
LABELS_PATH = MODELS_DIR / "labels.json"
TREATMENTS_PATH = KB_DIR / "treatments.json"

MODEL_URL = "https://huggingface.co/onnx-community/mobilenet_v2_1.0_224-plant-disease-identification-ONNX/resolve/main/onnx/model.onnx"

LABELS = [
    "Apple Scab",
    "Apple with Black Rot",
    "Cedar Apple Rust",
    "Healthy Apple",
    "Healthy Blueberry Plant",
    "Cherry with Powdery Mildew",
    "Healthy Cherry Plant",
    "Corn (Maize) with Cercospora and Gray Leaf Spot",
    "Corn (Maize) with Common Rust",
    "Corn (Maize) with Northern Leaf Blight",
    "Healthy Corn (Maize) Plant",
    "Grape with Black Rot",
    "Grape with Esca (Black Measles)",
    "Grape with Isariopsis Leaf Spot",
    "Healthy Grape Plant",
    "Orange with Citrus Greening",
    "Peach with Bacterial Spot",
    "Healthy Peach Plant",
    "Bell Pepper with Bacterial Spot",
    "Healthy Bell Pepper Plant",
    "Potato with Early Blight",
    "Potato with Late Blight",
    "Healthy Potato Plant",
    "Healthy Raspberry Plant",
    "Healthy Soybean Plant",
    "Squash with Powdery Mildew",
    "Strawberry with Leaf Scorch",
    "Healthy Strawberry Plant",
    "Tomato with Bacterial Spot",
    "Tomato with Early Blight",
    "Tomato with Late Blight",
    "Tomato with Leaf Mold",
    "Tomato with Septoria Leaf Spot",
    "Tomato with Spider Mites or Two-spotted Spider Mite",
    "Tomato with Target Spot",
    "Tomato Yellow Leaf Curl Virus",
    "Tomato Mosaic Virus",
    "Healthy Tomato Plant"
]

def generate_treatments():
    """Generates comprehensive agronomy guidance in English and Malayalam for all 38 classes."""
    kb = {}
    
    # Template helper
    for label in LABELS:
        is_healthy = "healthy" in label.lower()
        parts = label.split(" with ") if " with " in label else label.split(" (")
        plant = parts[0].replace("Healthy ", "").strip()
        if "Tomato" in label: plant = "Tomato"
        elif "Apple" in label: plant = "Apple"
        elif "Cherry" in label: plant = "Cherry"
        elif "Corn" in label: plant = "Corn (Maize)"
        elif "Grape" in label: plant = "Grape"
        elif "Peach" in label: plant = "Peach"
        elif "Potato" in label: plant = "Potato"
        elif "Bell Pepper" in label: plant = "Bell Pepper"
        elif "Strawberry" in label: plant = "Strawberry"
        elif "Squash" in label: plant = "Squash"
        elif "Orange" in label: plant = "Orange"
        elif "Blueberry" in label: plant = "Blueberry"
        elif "Raspberry" in label: plant = "Raspberry"
        elif "Soybean" in label: plant = "Soybean"

        cond_en = label if not is_healthy else "Healthy Leaf"
        cond_ml = "ആരോഗ്യമുള്ള ഇല" if is_healthy else label
        
        if is_healthy:
            entry = {
                "plant": plant,
                "healthy": True,
                "condition": {"en": "Healthy", "ml": "ആരോഗ്യമുള്ളത്"},
                "means": {
                    "en": f"The {plant} leaf shows normal chlorophyll and cellular structure with no visible pathogens.",
                    "ml": f"ഈ {plant} ഇലയിൽ രോഗലക്ഷണങ്ങളൊന്നും കണ്ടെത്തിയില്ല. ഇല പൂർണ്ണ ആരോഗ്യവത്താണ്."
                },
                "treatment": {
                    "en": ["No chemical treatment needed."],
                    "ml": ["മരുന്നുകൾ നൽകേണ്ടതില്ല."]
                },
                "prevention": {
                    "en": ["Maintain balanced watering schedule.", "Inspect foliage weekly for early pest signs.", "Ensure proper sunlight and ventilation."],
                    "ml": ["കൃത്യമായ അളവിൽ വെള്ളം നൽകുക.", "ആഴ്ചയിലൊരിക്കൽ ഇലകൾ പരിശോധിച്ച് കീടബാധയില്ലെന്ന് ഉറപ്പാക്കുക."]
                }
            }
        elif "Early Blight" in label:
            entry = {
                "plant": plant,
                "healthy": False,
                "condition": {"en": f"{plant} Early Blight", "ml": "ഏർലി ബ്ലൈറ്റ് (കരിമ്പൻ രോഗം)"},
                "means": {
                    "en": "Fungal infection caused by Alternaria. Produces dark brown spots with characteristic concentric rings (target boards) on older leaves.",
                    "ml": "ഫംഗസ് ബാധ മൂലം ഇലകളിൽ ഇരുണ്ട തവിട്ടുനിറത്തിലുള്ള വളയങ്ങളോട് കൂടിയ പുള്ളികൾ ഉണ്ടാവുന്നു."
                },
                "treatment": {
                    "en": [
                        "Prune and destroy infected lower leaves immediately.",
                        "Apply copper-based fungicide or Mancozeb as recommended by Krishi Bhavan.",
                        "Avoid overhead splashing while irrigating."
                    ],
                    "ml": [
                        "രോഗം ബാധിച്ച ഇലകൾ പറിച്ചുമാറ്റി നശിപ്പിക്കുക.",
                        "കൃഷിഭവന്റെ നിർദ്ദേശപ്രകാരം കോപ്പർ കുമിൾനാശിനി തളിക്കുക.",
                        "ഇലകളിൽ വെള്ളം തളിക്കാതെ വേരിലേക്ക് മാത്രം നനയ്ക്കുക."
                    ]
                },
                "prevention": {
                    "en": ["Practice crop rotation (avoid planting Solanaceae in succession).", "Mulch soil around the base to prevent fungal spores splashing.", "Maintain adequate spacing for airflow."],
                    "ml": ["വിളപരിക്രമണം നടത്തുക.", "ചെടികൾ തമ്മിൽ ആവശ്യത്തിന് അകലം പാലിക്കുക.", "മണ്ണിൽ പുതയിടുക."]
                }
            }
        elif "Late Blight" in label:
            entry = {
                "plant": plant,
                "healthy": False,
                "condition": {"en": f"{plant} Late Blight", "ml": "ലേറ്റ് ബ്ലൈറ്റ് (മുരടിപ്പ് രോഗം)"},
                "means": {
                    "en": "Destructive disease caused by Phytophthora infestans. Appears as water-soaked lesions that turn purplish-black rapidly in cool, wet conditions.",
                    "ml": "തണുപ്പും ഈർപ്പവുമുള്ള കാലാവസ്ഥയിൽ അതിവേഗം പടരുന്ന മാരകമായ ഫംഗസ് രോഗം. ഇലകളിൽ നനഞ്ഞ പാടുകൾ വന്ന് കറുത്തുപോകുന്നു."
                },
                "treatment": {
                    "en": [
                        "Remove severely affected plants to protect healthy ones.",
                        "Apply approved systemic fungicide (e.g., Metalaxyl + Mancozeb / Ridomil) at early onset.",
                        "Consult agricultural extension officer immediately."
                    ],
                    "ml": [
                        "രോഗം മൂർച്ഛിച്ച ചെടികൾ വേരോടെ പിഴുത് നശിപ്പിക്കുക.",
                        "കൃഷിഭവന്റെ നിർദ്ദേശപ്രകാരം കുമിൾനാശിനി തളിക്കുക."
                    ]
                },
                "prevention": {
                    "en": ["Use certified disease-free seeds/seedlings.", "Ensure well-drained soil.", "Avoid prolonged wet foliage."],
                    "ml": ["രോഗമില്ലാത്ത തൈകൾ മാത്രം നടുക.", "വെള്ളക്കെട്ട് ഒഴിവാക്കുക."]
                }
            }
        elif "Bacterial Spot" in label:
            entry = {
                "plant": plant,
                "healthy": False,
                "condition": {"en": f"{plant} Bacterial Spot", "ml": "ബാക്ടീരിയൽ പുള്ളി രോഗം"},
                "means": {
                    "en": "Bacterial disease causing small, dark, angular water-soaked lesions on leaves and fruit.",
                    "ml": "ബാക്ടീരിയ മൂലമുണ്ടാകുന്ന രോഗം. ഇലകളിൽ ചെറിയ ഇരുണ്ട പുള്ളികൾ കാണപ്പെടുന്നു."
                },
                "treatment": {
                    "en": [
                        "Spray copper hydroxide or bactericide per Krishi Bhavan guidance.",
                        "Remove and dispose of fallen diseased leaves.",
                        "Do not work in wet fields to prevent spreading bacteria."
                    ],
                    "ml": [
                        "കോപ്പർ ഹൈഡ്രോക്സൈഡ് അല്ലെങ്കിൽ നിർദ്ദേശിച്ച മരുന്ന് തളിക്കുക.",
                        "ഉണങ്ങിയതും രോഗം ബാധിച്ചതുമായ ഇലകൾ നീക്കം ചെയ്യുക."
                    ]
                },
                "prevention": {
                    "en": ["Use clean, pathogen-free seeds.", "Drip irrigation to keep canopy dry.", "Sterilize pruning tools."],
                    "ml": ["തുള്ളിനന രീതി ഉപയോഗിക്കുക.", "ഉപകരണങ്ങൾ വൃത്തിയായി സൂക്ഷിക്കുക."]
                }
            }
        elif "Yellow Leaf Curl" in label:
            entry = {
                "plant": plant,
                "healthy": False,
                "condition": {"en": "Tomato Yellow Leaf Curl Virus (TYLCV)", "ml": "ഇലചുരുളൽ വൈറസ് രോഗം"},
                "means": {
                    "en": "Viral disease transmitted primarily by Whiteflies (Bemisia tabaci). Leads to upward curling, yellowing leaf margins, and stunted growth.",
                    "ml": "വെള്ളീച്ച പരത്തുന്ന വൈറസ് രോഗം. ഇലകൾ മുകളിലേക്ക് ചുരുളുകയും മഞ്ഞളിക്കുകയും ചെടി മുരടിക്കുകയും ചെയ്യുന്നു."
                },
                "treatment": {
                    "en": [
                        "Control whitefly vectors using yellow sticky traps.",
                        "Spray neem oil (5 ml/L) with mild soap as an organic insect repellent.",
                        "Remove severely stunted plants to avoid spreading virus."
                    ],
                    "ml": [
                        "മഞ്ഞക്കെണികൾ സ്ഥാപിച്ച് വെള്ളീച്ചകളെ നശിപ്പിക്കുക.",
                        "വേപ്പെണ്ണ വെളുത്തുള്ളി മിശ്രിതം അല്ലെങ്കിൽ വേപ്പെണ്ണ സ്പ്രേ ചെയ്യുക.",
                        "വൈറസ് ബാധിച്ച ചെടികൾ മാറ്റി നശിപ്പിക്കുക."
                    ]
                },
                "prevention": {
                    "en": ["Use insect-proof netting in nurseries.", "Plant virus-resistant hybrid varieties."],
                    "ml": ["രോഗപ്രതിരോധശേഷിയുള്ള വിത്തിനകങ്ങൾ തിരഞ്ഞെടുക്കുക."]
                }
            }
        elif "Mosaic Virus" in label:
            entry = {
                "plant": plant,
                "healthy": False,
                "condition": {"en": "Mosaic Virus", "ml": "മൊസൈക്ക് വൈറസ് രോഗം"},
                "means": {
                    "en": "Viral infection causing mottled light/dark green mosaic patterns on leaves, distortion, and reduced yield.",
                    "ml": "ഇലകളിൽ പച്ചയും മഞ്ഞയും കലർന്ന പാടുകൾ ഉണ്ടാകുന്നു."
                },
                "treatment": {
                    "en": [
                        "No direct chemical cure for viral infection; cull diseased plants promptly.",
                        "Wash hands and tools with soap after handling affected crops.",
                        "Control aphid vectors organically."
                    ],
                    "ml": [
                        "വൈറസ് ബാധിച്ച ചെടികൾ നീക്കം ചെയ്യുക.",
                        "കീടങ്ങളെ നിയന്ത്രിക്കാൻ ജൈവ കീടനാശിനികൾ ഉപയോഗിക്കുക."
                    ]
                },
                "prevention": {
                    "en": ["Refrain from using tobacco products near tomato crops.", "Disinfect shears with 10% bleach solution."],
                    "ml": ["തോട്ടത്തിൽ ജോലി ചെയ്യുമ്പോൾ ശുചിത്വം പാലിക്കുക."]
                }
            }
        elif "Powdery Mildew" in label:
            entry = {
                "plant": plant,
                "healthy": False,
                "condition": {"en": f"{plant} Powdery Mildew", "ml": "ചാരപ്പൂപ്പ് രോഗം (പൗഡറി മിൽഡ്യൂ)"},
                "means": {
                    "en": "Fungal growth appearing as white or grayish talcum-like powder patches on the upper surface of leaves.",
                    "ml": "ഇലകളുടെ മുകൾഭാഗത്ത് വെളുത്ത പൊടി വിതറിയതുപോലെ പൂപ്പൽ കാണപ്പെടുന്നു."
                },
                "treatment": {
                    "en": [
                        "Spray wettable sulfur or potassium bicarbonate solution.",
                        "Neem oil spray (organic control).",
                        "Ensure direct morning sunlight to inhibit fungal spores."
                    ],
                    "ml": [
                        "നനയ്ക്കാവുന്ന ഗന്ധകം (Wettable Sulphur) അല്ലെങ്കിൽ വേപ്പെണ്ണ തളിക്കുക.",
                        "ചെടികൾക്ക് നല്ല വെയിൽ കിട്ടുന്നുണ്ടെന്ന് ഉറപ്പാക്കുക."
                    ]
                },
                "prevention": {
                    "en": ["Prune crowded branches to improve airflow.", "Avoid excessive nitrogen fertilization."],
                    "ml": ["വായുസഞ്ചാരം വർദ്ധിപ്പിക്കാൻ കൊമ്പുകൾ കോതുക."]
                }
            }
        elif "Spider Mites" in label:
            entry = {
                "plant": plant,
                "healthy": False,
                "condition": {"en": "Spider Mite Infestation", "ml": "മണ്ഡരി ബാധ (ചെള്ളുകൾ)"},
                "means": {
                    "en": "Tiny arachnid pests living underneath leaves, sucking sap and creating yellow speckles and fine webbing.",
                    "ml": "ഇലയുടെ അടിഭാഗത്തിരുന്ന് നീരൂറ്റിക്കുടിക്കുന്ന സൂക്ഷ്മ കീടങ്ങൾ. നേർത്ത വലയും മഞ്ഞപ്പുള്ളികളും ഉണ്ടാക്കുന്നു."
                },
                "treatment": {
                    "en": [
                        "Spray forceful jet of water under leaves to dislodge mites.",
                        "Apply neem oil or insecticidal soap solution.",
                        "In severe cases, use approved miticide under local agronomist guidance."
                    ],
                    "ml": [
                        "ഇലയുടെ അടിഭാഗത്തേക്ക് ശക്തമായി വെള്ളം ചീറ്റിക്കുക.",
                        "വേപ്പെണ്ണ മിശ്രിതം തളിക്കുക."
                    ]
                },
                "prevention": {
                    "en": ["Keep humidity balanced — mites thrive in hot, dusty, dry conditions.", "Encourage natural predatory mites."],
                    "ml": ["അമിത വരൾച്ച ഒഴിവാക്കുക, ആവശ്യത്തിന് ഈർപ്പം നിലനിർത്തുക."]
                }
            }
        elif "Rust" in label:
            entry = {
                "plant": plant,
                "healthy": False,
                "condition": {"en": f"{plant} Rust", "ml": "തുരുമ്പ് രോഗം (റസ്റ്റ്)"},
                "means": {
                    "en": "Fungal disease causing reddish-brown, orange, or yellowish powdery pustules on foliage.",
                    "ml": "ഇലകളിൽ തുരുമ്പ് പിടിച്ചതുപോലെ ചെമ്പ് നിറത്തിലുള്ള തടിപ്പുകൾ കാണപ്പെടുന്നു."
                },
                "treatment": {
                    "en": [
                        "Remove and destroy infected leaves.",
                        "Apply sulfur-based or triazole fungicide recommended by Krishi Bhavan.",
                        "Keep foliage dry."
                    ],
                    "ml": [
                        "രോഗബാധയുള്ള ഇലകൾ നശിപ്പിക്കുക.",
                        "കൃഷിഭവന്റെ നിർദ്ദേശപ്രകാരം കുമിൾനാശിനി തളിക്കുക."
                    ]
                },
                "prevention": {
                    "en": ["Plant resistant varieties.", "Avoid high density planting."],
                    "ml": ["പ്രതിരോധശേഷിയുള്ള വിത്തുകൾ ഉപയോഗിക്കുക."]
                }
            }
        else:
            # General fallback entry for other conditions (e.g. Scab, Leaf Scorch, Mold, etc.)
            entry = {
                "plant": plant,
                "healthy": False,
                "condition": {"en": cond_en, "ml": cond_ml},
                "means": {
                    "en": f"Folier pathogen detected affecting {plant} leaf vitality.",
                    "ml": f"{plant} ഇലയിൽ ഫംഗസ് അല്ലെങ്കിൽ കീടബാധയുടെ ലക്ഷണങ്ങൾ കണ്ടെത്തി."
                },
                "treatment": {
                    "en": [
                        "Isolate or prune visibly damaged leaves.",
                        "Spray organic bio-pesticide or neem-based spray.",
                        "Show sample to your local Krishi Bhavan officer for precise chemical dosage."
                    ],
                    "ml": [
                        "കേടായ ഇലകൾ മുറിച്ചു മാറ്റുക.",
                        "ജൈവ കുമിൾനാശിനി അല്ലെങ്കിൽ വേപ്പെണ്ണ സ്പ്രേ ചെയ്യുക.",
                        "കൃത്യമായ മരുന്നിനായി കൃഷിഭവനുമായി ബന്ധപ്പെടുക."
                    ]
                },
                "prevention": {
                    "en": ["Maintain recommended soil moisture levels.", "Sterilize garden equipment.", "Avoid waterlogging."],
                    "ml": ["മണ്ണിലെ ഈർപ്പം ക്രമമായി നിലനിർത്തുക.", "വെള്ളക്കെട്ട് ഒഴിവാക്കുക."]
                }
            }
        
        kb[label] = entry
    
    return kb

def main():
    print("=" * 60)
    print("TERRA - PRE-TRAINED LEAF DISEASE MODEL SETUP")
    print("=" * 60)

    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    KB_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Download Model if missing
    if not MODEL_PATH.exists():
        print(f"\n[1/3] Downloading pre-trained MobileNetV2 ONNX model (8.8 MB)...")
        print(f"      From: {MODEL_URL}")
        
        def reporthook(blocknum, blocksize, totalsize):
            read = blocknum * blocksize
            if totalsize > 0:
                percent = read * 100 / totalsize
                sys.stdout.write(f"\r      Progress: {percent:5.1f}% ({read / 1024 / 1024:.2f} MB)")
                sys.stdout.flush()
        
        urllib.request.urlretrieve(MODEL_URL, MODEL_PATH, reporthook)
        print("\n      [OK] Download complete!")
    else:
        print(f"\n[1/3] ONNX model already exists at: {MODEL_PATH}")

    # 2. Generate labels.json
    print("\n[2/3] Writing labels.json (38 PlantVillage classes)...")
    LABELS_PATH.write_text(json.dumps(LABELS, indent=2))
    print(f"      [OK] Saved {len(LABELS)} classes to: {LABELS_PATH}")

    # 3. Generate treatments.json
    print("\n[3/3] Generating treatments.json with English + Malayalam guidance...")
    kb = generate_treatments()
    TREATMENTS_PATH.write_text(json.dumps(kb, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"      [OK] Saved {len(kb)} treatment entries to: {TREATMENTS_PATH}")

    # 4. Verify with ONNX Runtime
    print("\n[4/4] Verifying model loading with onnxruntime...")
    try:
        import onnxruntime as ort
        import numpy as np

        sess = ort.InferenceSession(str(MODEL_PATH), providers=["CPUExecutionProvider"])
        input_name = sess.get_inputs()[0].name
        dummy_input = np.zeros((1, 3, 224, 224), dtype=np.float32)
        out = sess.run(None, {input_name: dummy_input})
        print(f"      [OK] Inference verified! Output shape: {out[0].shape}")
        print("\n" + "=" * 60)
        print("SUCCESS: Leaf disease detection system is READY!")
        print("=" * 60)
    except Exception as e:
        print(f"      [ERROR] Could not run verification: {e}")
        sys.exit(1)

if __name__ == "__main__":
    main()
