"""
fmhy_search.py — Pure Python FMHY Wiki Search
Extracted from fmhy-search.py for integration into the search pipeline.
"""
import requests
import base64
import re
import os
import time

# Attempt to load markdownify for the Fluffle.cc HTML -> Markdown conversion
try:
    from markdownify import markdownify as md
    HAS_MARKDOWNIFY = True
except ImportError:
    HAS_MARKDOWNIFY = False

# ── Config ──
doAltIndexing = True
doBase64Decoding = True

CACHE_DIR = ".fmhy_cache"
CACHE_EXPIRY = 24 * 60 * 60  # 1 day in seconds

# Ensure cache directory exists
if not os.path.exists(CACHE_DIR):
    os.makedirs(CACHE_DIR)

# ── Caching Logic ──
def fetch_with_cache(url: str, filename: str, process_func=None) -> str:
    """
    Fetches a URL and caches it. If process_func is provided, it will process 
    the raw text (e.g., HTML -> Markdown) BEFORE saving it to the cache.
    """
    cache_path = os.path.join(CACHE_DIR, filename)
    
    # Check if cache exists and is fresh
    if os.path.exists(cache_path):
        file_age = time.time() - os.path.getmtime(cache_path)
        if file_age < CACHE_EXPIRY:
            with open(cache_path, 'r', encoding='utf-8') as f:
                return f.read()
    
    # If cache is missing or expired, download the file
    try:
        page = requests.get(url).text
        
        # Process the raw text BEFORE caching if a function is provided
        if process_func:
            page = process_func(page)
            
        # Save to cache
        with open(cache_path, 'w', encoding='utf-8') as f:
            f.write(page)
        return page
    except Exception as e:
        # Fallback to expired cache if download fails and cache exists
        if os.path.exists(cache_path):
            with open(cache_path, 'r', encoding='utf-8') as f:
                return f.read()
        raise e

def convert_fluffle_html_to_md(html_page: str) -> str:
    """Helper to parse Fluffle HTML into Markdown"""
    if not HAS_MARKDOWNIFY:
        raise ImportError("The 'markdownify' module is required to parse fluffle.cc. Please run: pip install markdownify")
    return md(html_page, heading_style="ATX", strip=['script', 'style', 'meta', 'link']).replace("\r", "")


# ── Wiki Chunk Download ──
def dlWikiChunk(fileName, icon, redditSubURL):
    if fileName == 'NSFWPiracy.md':
        url = "https://fluffle.cc/fmfy"
        # Fetch HTML, convert to MD, and cache the *Markdown* as NSFWPiracy.md
        page = fetch_with_cache(url, fileName, process_func=convert_fluffle_html_to_md)
            
    elif not fileName == 'base64.md':
        url = "https://raw.githubusercontent.com/fmhy/edit/refs/heads/main/docs/" + fileName.lower()
        page = fetch_with_cache(url, fileName)
    elif fileName == 'base64.md':
        url = "https://rentry.co/FMHYB64/raw"
        page = fetch_with_cache(url, fileName).replace("\r", "")

    baseURL = "https://fmhy.net/"
    if not fileName == 'base64.md':
        subURL = fileName.replace(".md", "").lower()
        lines = page.split('\n')
        lines = addPretext(lines, icon, baseURL, subURL)
    elif fileName == 'base64.md':
        lines = extract_base64_sections(page)

    return lines

def addPretext(lines, icon, baseURL, subURL):
    modified_lines = []
    currMdSubheading = ""
    currSubCat = ""
    currSubSubCat = ""

    for line in lines:
        if line.startswith("#"):
            if not subURL == "storage":
                if line.startswith("# ►"):
                    currMdSubheading = "#" + line.replace("# ►", "").strip().replace(" / ", "-").replace(" ", "-").lower()
                    currSubCat = "/ " + line.replace("# ►", "").strip() + " "
                    currSubSubCat = ""
                elif line.startswith("## ▷"):
                    if not subURL == "non-english":
                        currMdSubheading = "#" + line.replace("## ▷", "").strip().replace(" / ", "-").replace(" ", "-").lower()
                    currSubSubCat = "/ " + line.replace("## ▷", "").strip() + " "
            elif subURL == "storage":
                if line.startswith("## "):
                    currMdSubheading = "#" + line.replace("## ", "").strip().replace(" / ", "-").replace(" ", "-").lower()
                    currSubCat = "/ " + line.replace("## ", "").strip() + " "
                    currSubSubCat = ""
                elif line.startswith("### "):
                    currMdSubheading = "#" + line.replace("### ", "").strip().replace(" / ", "-").replace(" ", "-").lower()
                    currSubSubCat = "/ " + line.replace("### ", "").strip() + " "

            if 'http' in currSubCat: currSubCat = ''
            if 'http' in currSubSubCat: currSubSubCat = ''

        elif any(char.isalpha() for char in line):
            preText = f"[{icon}{currSubCat}{currSubSubCat}]({baseURL}{subURL}{currMdSubheading}) ► "
            if line.startswith("* "): line = line[2:]
            modified_lines.append(preText + line)

    return modified_lines

def fix_base64_string(encoded_string):
    missing_padding = len(encoded_string) % 4
    if missing_padding != 0:
        encoded_string += '=' * (4 - missing_padding)
    return encoded_string

def decode_base64_in_backticks(input_string):
    def base64_decode(match):
        encoded_data = match.group(0)[1:-1]
        decoded_bytes = base64.b64decode(fix_base64_string(encoded_data))
        try:
            return decoded_bytes.decode()
        except:
            return encoded_data

    pattern = r"`[^`]+`"
    return re.sub(pattern, base64_decode, input_string)

def remove_empty_lines(text):
    lines = text.split('\n')
    non_empty_lines = [line for line in lines if line.strip()]
    return '\n'.join(non_empty_lines)

def extract_base64_sections(base64_page):
    sections = base64_page.split("***")
    formatted_sections = []
    for section in sections:
        formatted_section = remove_empty_lines(section.strip().replace("#### ", "").replace("\n\n", " - ").replace("\n", ", "))
        if doBase64Decoding: formatted_section = decode_base64_in_backticks(formatted_section)
        formatted_section = '[🔑Base64](https://rentry.co/FMHYBase64) ► ' + formatted_section
        formatted_sections.append(formatted_section)
    return formatted_sections

# ── Indexing ──
_wiki_lines = None

def get_all_lines(force_refresh=False):
    global _wiki_lines
    if _wiki_lines is not None and not force_refresh:
        return _wiki_lines

    wikiChunks = [
        dlWikiChunk("video.md", "📺", "video"),
        dlWikiChunk("ai.md", "🤖", "ai"),
        dlWikiChunk("mobile.md", "📱", "android"),
        dlWikiChunk("audio.md", "🎵", "audio"),
        dlWikiChunk("downloading.md", "💾", "download"),
        dlWikiChunk("educational.md", "🧠", "edu"),
        dlWikiChunk("gaming.md", "🎮", "games"),
        dlWikiChunk("privacy.md", "📛", "adblock-vpn-privacy"),
        dlWikiChunk("system-tools.md", "💻", "system-tools"),
        dlWikiChunk("file-tools.md", "🗃️", "file-tools"),
        dlWikiChunk("internet-tools.md", "🔗", "internet-tools"),
        dlWikiChunk("social-media-tools.md", "💬", "social-media"),
        dlWikiChunk("text-tools.md", "📝", "text-tools"),
        dlWikiChunk("video-tools.md", "📼", "video-tools"),
        dlWikiChunk("misc.md", "📂", "misc"),
        dlWikiChunk("reading.md", "📗", "reading"),
        dlWikiChunk("torrenting.md", "🌀", "torrent"),
        dlWikiChunk("img-tools.md", "📷", "img-tools"),
        dlWikiChunk("gaming-tools.md", "👾", "gaming-tools"),
        dlWikiChunk("linux-macos.md", "🐧🍏", "linux"),
        dlWikiChunk("developer-tools.md", "🖥️", "dev-tools"),
        dlWikiChunk("non-english.md", "🌏", "non-eng"),
        dlWikiChunk("storage.md", "🗄️", "storage"),
        dlWikiChunk("base64.md", "🔑", "base64"),
        dlWikiChunk("NSFWPiracy.md", "🌶", "https://saidit.net/s/freemediafuckyeah/wiki/index")
    ]
    _wiki_lines = [item for sublist in wikiChunks for item in sublist]
    return _wiki_lines

# ── Search Helpers ──
def removeEmptyStringsFromList(stringList):
    return [string for string in stringList if string != '']

def checkList1isInList2(list1, list2):
    for element in list1:
        if element not in list2:
            return False
    return True

def checkWordForWordMatch(line, searchQuery):
    lineWords = removeEmptyStringsFromList(line.lower().replace('[', ' ').replace(']', ' ').split(' '))
    lineWords = [element.strip() for element in lineWords]
    searchQueryWords = removeEmptyStringsFromList(searchQuery.lower().split(' '))
    return checkList1isInList2(searchQueryWords, lineWords)

def moveBetterMatchesToFront(myList, searchQuery):
    bumped = []
    notBumped = []
    for element in myList:
        if checkWordForWordMatch(element, searchQuery):
            bumped.append(element)
        else:
            notBumped.append(element)
    return (bumped + notBumped)

def getOnlyFullWordMatches(lineList, searchQuery):
    return [line for line in lineList if checkWordForWordMatch(line, searchQuery)]

def getLinesThatContainAllWords(lineList, searchQuery):
    words = removeEmptyStringsFromList(searchQuery.lower().split(' '))
    bumped = []
    for line in lineList:
        lineModdedForChecking = line.replace('https://www.reddit.com/r/FREEMEDIAHECKYEAH/wiki/', '/').replace('https://fmhy.net/', '/').lower()
        for word in words:
            if word not in lineModdedForChecking:
                break
        else:
            bumped.append(line)
    return bumped

def filterLines(lineList, searchQuery):
    if len(searchQuery) <= 2 or (searchQuery == searchQuery.upper() and len(searchQuery) <= 5):
        return getOnlyFullWordMatches(lineList, searchQuery)
    else:
        return getLinesThatContainAllWords(lineList, searchQuery)

def filterOutTitleLines(lineList):
    filteredList = []
    sectionTitleList = []
    for line in lineList:
        if line[0] != "#":
            filteredList.append(line)
        else:
            sectionTitleList.append(line)
    return [filteredList, sectionTitleList]

# ── Main Search Interface ──
def search_fmhy(query: str, max_results: int = 50) -> dict:
    """
    Search the FMHY wiki. Returns dict with:
    - results: list of matching lines (markdown formatted)
    - sections: list of matching section titles
    - count: total result count
    """
    query = query.strip()
    if not query:
        return {"results": [], "sections": [], "count": 0}

    lineList = get_all_lines()
    linesFoundPrev = filterLines(lineList, query)

    # If too many, restrict to full word matches
    if len(linesFoundPrev) > 300:
        linesFoundPrev = getOnlyFullWordMatches(linesFoundPrev, query)

    linesFoundPrev = moveBetterMatchesToFront(linesFoundPrev, query)
    linesFoundAll = filterOutTitleLines(linesFoundPrev)
    linesFound = linesFoundAll[0]
    sectionTitleList = linesFoundAll[1]

    return {
        "results": linesFound[:max_results],
        "sections": sectionTitleList,
        "count": len(linesFound)
    }

def fmhy_results_to_pages(fmhy_results: list[str]) -> list[dict]:
    """
    Convert FMHY markdown lines into 'page' dicts compatible with web_operations.py
    """
    pages = []
    for line in fmhy_results[:15]:  # top 15 FMHY results
        # Extract URL from markdown link if present
        url_match = re.search(r'\]\((https?://[^\)]+)\)', line)
        url = url_match.group(1) if url_match else "https://fmhy.net/"

        # Clean line for main_text (remove markdown link syntax for readability)
        clean_text = re.sub(r'\[([^\]]+)\]\([^)]+\)', r'\1', line)

        pages.append({
            "title": "FMHY Wiki",
            "url": url,
            "source_type": "fmhy",
            "epistemic_tier": "community_sentiment",  # FMHY is community-curated
            "main_text": clean_text,
            "snippet": clean_text[:200],
            "authority": 0.85,  # High authority for piracy topics
            "freshness": 0.9,   # FMHY is actively maintained
            "fetch_method": "fmhy_api",
            "composite_score": 0.95,  # Boost FMHY results
        })
    return pages


# commandline args
if __name__ == "__main__":
    import sys
    if len(sys.argv) < 2:
        print("Usage: python fmhy_search.py <query>")
        sys.exit(1)
    query = " ".join(sys.argv[1:])
    results = search_fmhy(query)
    print("Results:", results["results"])
    print("Sections:", results["sections"])
    print("Count:", results["count"])