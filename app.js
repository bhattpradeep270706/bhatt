// Global state
let mediaRecorder = null;
let audioChunks = [];
let isRecording = false;

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    initializeEventListeners();
    initializeDragAndDrop();
});

function initializeEventListeners() {
    // Tab switching
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const tabName = e.target.dataset.tab;
            switchTab(tabName);
        });
    });

    // Text processing
    document.getElementById('processTextBtn').addEventListener('click', () => {
        const text = document.getElementById('textInput').value.trim();
        if (text) {
            processText(text);
        } else {
            alert('Please enter some text to summarize.');
        }
    });

    // Audio recording
    document.getElementById('recordBtn').addEventListener('click', toggleRecording);

    // File input
    document.getElementById('fileInput').addEventListener('change', handleFileUpload);
}

function switchTab(tabName) {
    // Update tab buttons
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tab === tabName);
    });

    // Update tab content
    document.querySelectorAll('.tab-content').forEach(content => {
        content.classList.toggle('active', content.id === `${tabName}Tab`);
    });
}

function initializeDragAndDrop() {
    const uploadBox = document.getElementById('uploadBox');
    
    uploadBox.addEventListener('dragover', (e) => {
        e.preventDefault();
        uploadBox.classList.add('dragover');
    });

    uploadBox.addEventListener('dragleave', () => {
        uploadBox.classList.remove('dragover');
    });

    uploadBox.addEventListener('drop', (e) => {
        e.preventDefault();
        uploadBox.classList.remove('dragover');
        const files = e.dataTransfer.files;
        handleFiles(files);
    });
}

function handleFileUpload(e) {
    handleFiles(e.target.files);
}

async function handleFiles(files) {
    for (const file of Array.from(files)) {
        const fileName = file.name.toLowerCase();
        
        if (file.type.startsWith('text/') || fileName.endsWith('.txt')) {
            const reader = new FileReader();
            reader.onload = (e) => {
                document.getElementById('textInput').value = e.target.result;
                switchTab('text');
            };
            reader.readAsText(file);
        } else if (fileName.endsWith('.pdf')) {
            await extractTextFromPDF(file);
        } else if (fileName.endsWith('.pptx')) {
            await extractTextFromPPTX(file);
        } else if (fileName.endsWith('.ppt')) {
            alert('Old PPT format (.ppt) is not directly supported. Please convert to PPTX format or extract text manually. PPTX files are fully supported.');
        } else if (file.type.startsWith('audio/') || fileName.match(/\.(mp3|wav|m4a|ogg|webm)$/)) {
            await processAudioFile(file);
        } else {
            alert(`File type not supported: ${file.name}. Supported formats: TXT, PDF, PPT, PPTX, Audio files.`);
        }
    }
}

// PDF Text Extraction
async function extractTextFromPDF(file) {
    try {
        showProcessingIndicator();
        const processingIndicator = document.getElementById('processingIndicator');
        processingIndicator.querySelector('p').textContent = `Extracting text from PDF: ${file.name}...`;
        
        // Set up PDF.js worker
        if (typeof pdfjsLib === 'undefined') {
            alert('PDF.js library failed to load. Please check your internet connection.');
            hideProcessingIndicator();
            return;
        }
        
        pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        
        const arrayBuffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
        
        let fullText = '';
        const totalPages = pdf.numPages;
        
        // Extract text from all pages
        for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
            processingIndicator.querySelector('p').textContent = `Processing PDF page ${pageNum} of ${totalPages}...`;
            const page = await pdf.getPage(pageNum);
            const textContent = await page.getTextContent();
            const pageText = textContent.items.map(item => item.str).join(' ');
            fullText += pageText + '\n\n';
        }
        
        if (fullText.trim().length === 0) {
            alert('No text could be extracted from the PDF. It may be an image-based PDF or encrypted.');
            hideProcessingIndicator();
            return;
        }
        
        document.getElementById('textInput').value = fullText.trim();
        switchTab('text');
        hideProcessingIndicator();
        
        // Auto-process if text is extracted
        if (fullText.trim().length > 50) {
            setTimeout(() => {
                processText(fullText.trim());
            }, 500);
        }
    } catch (error) {
        console.error('PDF extraction error:', error);
        alert(`Error extracting text from PDF: ${error.message}`);
        hideProcessingIndicator();
    }
}

// PPTX Text Extraction
async function extractTextFromPPTX(file) {
    try {
        showProcessingIndicator();
        const processingIndicator = document.getElementById('processingIndicator');
        processingIndicator.querySelector('p').textContent = `Extracting text from PowerPoint: ${file.name}...`;
        
        if (typeof JSZip === 'undefined') {
            alert('JSZip library failed to load. Please check your internet connection.');
            hideProcessingIndicator();
            return;
        }
        
        const arrayBuffer = await file.arrayBuffer();
        const zip = await JSZip.loadAsync(arrayBuffer);
        
        let fullText = '';
        const slideFiles = [];
        
        // Find all slide XML files
        Object.keys(zip.files).forEach(relativePath => {
            const file = zip.files[relativePath];
            if (relativePath.startsWith('ppt/slides/slide') && relativePath.endsWith('.xml') && !file.dir) {
                slideFiles.push({ path: relativePath, file: file });
            }
        });
        
        // Sort slides by number
        slideFiles.sort((a, b) => {
            const aNum = parseInt(a.path.match(/slide(\d+)/)?.[1] || '0');
            const bNum = parseInt(b.path.match(/slide(\d+)/)?.[1] || '0');
            return aNum - bNum;
        });
        
        // Extract text from each slide
        for (let i = 0; i < slideFiles.length; i++) {
            processingIndicator.querySelector('p').textContent = `Processing slide ${i + 1} of ${slideFiles.length}...`;
            const slideContent = await slideFiles[i].file.async('text');
            const text = extractTextFromSlideXML(slideContent);
            if (text.trim()) {
                fullText += `Slide ${i + 1}:\n${text}\n\n`;
            }
        }
        
        // Also try to extract from notes and handout master
        try {
            const notesFiles = [];
            Object.keys(zip.files).forEach(relativePath => {
                const file = zip.files[relativePath];
                if (relativePath.startsWith('ppt/notesSlides/notesSlide') && relativePath.endsWith('.xml') && !file.dir) {
                    notesFiles.push({ path: relativePath, file: file });
                }
            });
            
            if (notesFiles.length > 0) {
                fullText += '\n--- Notes ---\n';
                for (const notesFile of notesFiles) {
                    const notesContent = await notesFile.file.async('text');
                    const notesText = extractTextFromSlideXML(notesContent);
                    if (notesText.trim()) {
                        fullText += notesText + '\n\n';
                    }
                }
            }
        } catch (e) {
            // Notes extraction is optional
            console.log('Notes extraction skipped:', e);
        }
        
        if (fullText.trim().length === 0) {
            alert('No text could be extracted from the PowerPoint file.');
            hideProcessingIndicator();
            return;
        }
        
        document.getElementById('textInput').value = fullText.trim();
        switchTab('text');
        hideProcessingIndicator();
        
        // Auto-process if text is extracted
        if (fullText.trim().length > 50) {
            setTimeout(() => {
                processText(fullText.trim());
            }, 500);
        }
    } catch (error) {
        console.error('PPTX extraction error:', error);
        alert(`Error extracting text from PowerPoint: ${error.message}`);
        hideProcessingIndicator();
    }
}

// Helper function to extract text from PPTX slide XML
function extractTextFromSlideXML(xmlContent) {
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlContent, 'text/xml');
    
    let text = '';
    const seenText = new Set(); // Avoid duplicates
    
    // Method 1: Extract text from <a:t> elements with namespace
    try {
        const textElements = xmlDoc.getElementsByTagNameNS('http://schemas.openxmlformats.org/drawingml/2006/main', 't');
        for (let i = 0; i < textElements.length; i++) {
            const textNode = textElements[i];
            const nodeText = textNode.textContent?.trim();
            if (nodeText && !seenText.has(nodeText)) {
                text += nodeText + ' ';
                seenText.add(nodeText);
            }
        }
    } catch (e) {
        // Namespace method failed, try alternatives
    }
    
    // Method 2: Extract all <t> elements (works with or without namespace)
    try {
        const allTextElements = xmlDoc.getElementsByTagName('t');
        for (let i = 0; i < allTextElements.length; i++) {
            const textNode = allTextElements[i];
            const nodeText = textNode.textContent?.trim();
            if (nodeText && nodeText.length > 0 && !seenText.has(nodeText)) {
                text += nodeText + ' ';
                seenText.add(nodeText);
            }
        }
    } catch (e) {
        console.log('Text extraction method 2 failed:', e);
    }
    
    // Method 3: Use XPath-like search for any text content in common elements
    try {
        const commonTags = ['p', 'r', 'a:p', 'a:r', 'a:t', 't'];
        commonTags.forEach(tag => {
            const elements = xmlDoc.getElementsByTagName(tag);
            for (let i = 0; i < elements.length; i++) {
                const element = elements[i];
                const elementText = element.textContent?.trim();
                if (elementText && elementText.length > 3 && !seenText.has(elementText)) {
                    // Only add if it's meaningful text (not single characters)
                    if (elementText.split(/\s+/).length > 1 || elementText.length > 3) {
                        text += elementText + ' ';
                        seenText.add(elementText);
                    }
                }
            }
        });
    } catch (e) {
        console.log('Text extraction method 3 failed:', e);
    }
    
    // Method 4: Fallback - extract all text content from the document
    if (text.trim().length === 0) {
        const allText = xmlDoc.documentElement?.textContent || xmlDoc.body?.textContent || '';
        if (allText.trim()) {
            text = allText.trim();
        }
    }
    
    return text.trim().replace(/\s+/g, ' '); // Normalize whitespace
}

// Audio Recording
async function toggleRecording() {
    if (!isRecording) {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            mediaRecorder = new MediaRecorder(stream);
            audioChunks = [];

            mediaRecorder.ondataavailable = (event) => {
                audioChunks.push(event.data);
            };

            mediaRecorder.onstop = () => {
                const audioBlob = new Blob(audioChunks, { type: 'audio/wav' });
                const audioUrl = URL.createObjectURL(audioBlob);
                const audio = document.getElementById('audioPlayback');
                audio.src = audioUrl;
                audio.style.display = 'block';
                document.getElementById('processAudioBtn').style.display = 'block';
                
                // Process audio using Web Speech API
                processAudioTranscription(audioBlob);
            };

            mediaRecorder.start();
            isRecording = true;
            document.getElementById('recordBtn').textContent = '⏹️ Stop Recording';
            document.getElementById('recordBtn').classList.add('recording');
            document.getElementById('audioStatus').textContent = 'Recording...';
        } catch (error) {
            console.error('Error accessing microphone:', error);
            alert('Unable to access microphone. Please check permissions.');
        }
    } else {
        mediaRecorder.stop();
        mediaRecorder.stream.getTracks().forEach(track => track.stop());
        isRecording = false;
        document.getElementById('recordBtn').textContent = '🎤 Start Recording';
        document.getElementById('recordBtn').classList.remove('recording');
        document.getElementById('audioStatus').textContent = 'Recording stopped. Processing...';
    }
}

// Audio File Processing
async function processAudioFile(file) {
    try {
        showProcessingIndicator();
        const processingIndicator = document.getElementById('processingIndicator');
        processingIndicator.querySelector('p').textContent = `Loading audio file: ${file.name}...`;
        
        // Create audio URL
        const audioUrl = URL.createObjectURL(file);
        const audio = document.getElementById('audioPlayback');
        audio.src = audioUrl;
        audio.style.display = 'block';
        
        // Switch to audio tab
        switchTab('audio');
        
        // Show the audio file info
        document.getElementById('audioStatus').innerHTML = `
            <strong>Audio File Loaded:</strong> ${file.name}<br>
            <small>Click "Transcribe Audio" to start transcription</small>
        `;
        
        hideProcessingIndicator();
        
        // Update process button
        const processBtn = document.getElementById('processAudioBtn');
        processBtn.style.display = 'block';
        processBtn.textContent = '🎙️ Transcribe Audio';
        processBtn.onclick = () => transcribeAudioFile(audio, file.name);
        
    } catch (error) {
        console.error('Error loading audio file:', error);
        alert(`Error loading audio file: ${error.message}`);
        hideProcessingIndicator();
    }
}

// Transcribe Audio File using Web Speech API
async function transcribeAudioFile(audioElement, fileName) {
    try {
        // Check if Web Speech API is available
        if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
            alert('Web Speech API is not supported in this browser. Please use Chrome, Edge, or another Chromium-based browser for audio transcription.');
            return;
        }
        
        showProcessingIndicator();
        const processingIndicator = document.getElementById('processingIndicator');
        processingIndicator.querySelector('p').textContent = 'Setting up audio transcription...';
        
        // Get SpeechRecognition
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        const recognition = new SpeechRecognition();
        
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = 'en-US';
        
        let fullTranscript = '';
        
        recognition.onresult = (event) => {
            let interimTranscript = '';
            
            for (let i = event.resultIndex; i < event.results.length; i++) {
                const transcript = event.results[i][0].transcript;
                if (event.results[i].isFinal) {
                    fullTranscript += transcript + ' ';
                } else {
                    interimTranscript += transcript;
                }
            }
            
            // Update status
            document.getElementById('audioStatus').innerHTML = `
                <strong>Transcribing:</strong> ${fileName}<br>
                <small>${fullTranscript.slice(-100)}${interimTranscript ? '...' : ''}</small>
            `;
        };
        
        recognition.onerror = (event) => {
            console.error('Speech recognition error:', event.error);
            if (event.error === 'no-speech') {
                alert('No speech detected in audio file. Please ensure the audio contains spoken content.');
            } else {
                alert(`Speech recognition error: ${event.error}`);
            }
            recognition.stop();
            hideProcessingIndicator();
        };
        
        recognition.onend = () => {
            hideProcessingIndicator();
            if (fullTranscript.trim().length > 0) {
                document.getElementById('audioStatus').innerHTML = `
                    <strong style="color: var(--success-color);">✓ Transcription Complete!</strong><br>
                    <small>Found ${fullTranscript.split('.').length} sentences</small>
                `;
                
                // Load transcript into text area
                document.getElementById('textInput').value = fullTranscript.trim();
                switchTab('text');
                
                // Auto-process the transcript
                setTimeout(() => {
                    processText(fullTranscript.trim());
                }, 500);
            } else {
                alert('No speech was detected. The audio file may not contain speech, or it may be too quiet.');
                document.getElementById('audioStatus').innerHTML = `
                    <strong>No speech detected</strong><br>
                    <small>Try adjusting audio volume or ensure the file contains clear speech</small>
                `;
            }
        };
        
        // Start recognition
        recognition.start();
        processingIndicator.querySelector('p').innerHTML = `
            <strong>Transcribing Audio File</strong><br>
            <small>Playing audio through speakers... Please ensure:<br>
            • Speakers/headphones are on and volume is adequate<br>
            • Microphone has permission and is working<br>
            • Environment is quiet for best results</small>
        `;
        
        // Play the audio
        audioElement.play().catch(err => {
            console.error('Error playing audio:', err);
            const playButton = document.createElement('button');
            playButton.className = 'process-btn';
            playButton.textContent = '▶️ Click to Play Audio';
            playButton.style.marginTop = '15px';
            playButton.onclick = () => {
                audioElement.play();
                playButton.remove();
            };
            processingIndicator.appendChild(playButton);
            alert('Browser blocked autoplay. Please click the play button when ready, or enable autoplay in your browser settings.');
        });
        
        // Stop recognition when audio ends
        audioElement.onended = () => {
            setTimeout(() => {
                recognition.stop();
            }, 1000); // Give it a moment to catch the last words
        };
        
    } catch (error) {
        console.error('Transcription error:', error);
        alert(`Error transcribing audio: ${error.message}`);
        hideProcessingIndicator();
    }
}

// Audio Processing (using Web Speech API) - For recorded audio
function processAudioTranscription(audioBlob) {
    // For recorded audio, we can use Web Speech API more directly
    // But since we're recording from mic, we should have captured the speech already
    // This is kept for compatibility
    const audioUrl = URL.createObjectURL(audioBlob);
    const audio = document.getElementById('audioPlayback');
    audio.src = audioUrl;
    
    document.getElementById('audioStatus').textContent = 'Recording saved. You can replay it or use the transcription feature.';
    
    // For recorded audio, suggest using the transcription button
    const processBtn = document.getElementById('processAudioBtn');
    processBtn.style.display = 'block';
    processBtn.textContent = '🎙️ Transcribe Recording';
    processBtn.onclick = () => transcribeAudioFile(audio, 'recording.wav');
}

// Main Processing Function
async function processText(text) {
    showProcessingIndicator();
    
    // Simulate processing delay
    setTimeout(() => {
        const summary = generateSummary(text);
        displaySummary(summary);
        hideProcessingIndicator();
    }, 2000);
}

function showProcessingIndicator() {
    document.getElementById('processingIndicator').style.display = 'block';
    document.getElementById('resultsSection').style.display = 'none';
}

function hideProcessingIndicator() {
    document.getElementById('processingIndicator').style.display = 'none';
}

// Advanced NLP-based Summary Generation with Three Layers
function generateSummary(text) {
    // Extract sentences
    const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 10);
    
    // Calculate importance scores (simplified TF-IDF approach)
    const words = text.toLowerCase().match(/\b\w{4,}\b/g) || [];
    const wordFreq = {};
    words.forEach(word => {
        wordFreq[word] = (wordFreq[word] || 0) + 1;
    });
    
    // Extract key concepts and themes
    const themes = extractThemes(text, wordFreq);
    
    // Categorize sentences into layers
    const categorizedSentences = sentences.map(sentence => {
        const sentenceLower = sentence.toLowerCase();
        const sentenceWords = sentenceLower.match(/\b\w{4,}\b/g) || [];
        const score = sentenceWords.reduce((sum, word) => {
            return sum + (wordFreq[word] || 0);
        }, 0) / (sentenceWords.length || 1);
        
        // Determine layer based on content characteristics
        let layer = 'context'; // default
        
        // Core Knowledge Layer indicators: definitions, key concepts, fundamental principles
        if (sentenceLower.match(/\b(is|are|means|defined|definition|concept|principle|fundamental|essential|key|core|basis|foundation)\b/) ||
            sentenceLower.match(/^[^,]*:\s/) || // Sentences starting with definitions
            sentenceWords.some(w => themes.includes(w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())) && score > 2) {
            layer = 'core';
        }
        // Context Layer: examples, applications, explanations, comparisons
        else if (sentenceLower.match(/\b(example|such as|including|for instance|application|used in|applied|compared|versus|difference|similar|context|background)\b/)) {
            layer = 'context';
        }
        
        return {
            sentence: sentence.trim(),
            score,
            words: sentenceWords,
            layer
        };
    });
    
    // Separate by layer and sort by score
    const coreKnowledge = categorizedSentences
        .filter(s => s.layer === 'core')
        .sort((a, b) => b.score - a.score)
        .slice(0, Math.max(3, Math.floor(sentences.length * 0.25)));
    
    const contextLayer = categorizedSentences
        .filter(s => s.layer === 'context')
        .sort((a, b) => b.score - a.score)
        .slice(0, Math.max(3, Math.floor(sentences.length * 0.3)));
    
    // Generate Cognitive Links
    const cognitiveLinks = generateCognitiveLinks(themes, text, wordFreq, coreKnowledge, contextLayer);
    
    // Enhance points with additional information
    const enhancedCoreKnowledge = coreKnowledge.map((point, idx) => ({
        text: cleanSentence(point.sentence),
        examples: generateExamples(point.sentence, text),
        importance: 'high',
        layer: 'core'
    }));
    
    const enhancedContextLayer = contextLayer.map(point => ({
        text: cleanSentence(point.sentence),
        examples: generateExamples(point.sentence, text),
        importance: 'medium',
        layer: 'context'
    }));
    
    // Generate Exam Questions
    //const examQuestions = generateExamQuestions(text, coreKnowledge, contextLayer, themes);
    
    return {
        coreKnowledge: enhancedCoreKnowledge,
        contextLayer: enhancedContextLayer,
        cognitiveLinks: cognitiveLinks,
        themes: themes
    };
}

function cleanSentence(sentence) {
    return sentence.trim().replace(/\s+/g, ' ').charAt(0).toUpperCase() + sentence.trim().slice(1);
}

// Generate Cognitive Links - connections between topics
function generateCognitiveLinks(themes, text, wordFreq, coreKnowledge, contextLayer) {
    const links = [];
    const textLower = text.toLowerCase();
    
    // Knowledge graph of related concepts
    const conceptRelations = {
        'neural network': ['machine learning', 'deep learning', 'artificial intelligence', 'backpropagation', 'activation function'],
        'deep learning': ['neural network', 'convolutional neural network', 'recurrent neural network', 'gradient descent', 'tensor'],
        'machine learning': ['neural network', 'algorithm', 'training', 'data', 'supervised learning', 'unsupervised learning'],
        'convolutional': ['image processing', 'computer vision', 'feature extraction', 'pooling', 'cnn'],
        'recurrent': ['sequence', 'natural language processing', 'time series', 'lstm', 'memory'],
        'transformer': ['attention', 'natural language processing', 'bert', 'gpt', 'encoder decoder'],
        'gradient': ['backpropagation', 'optimization', 'learning rate', 'derivative', 'loss function'],
        'optimization': ['gradient descent', 'adam', 'sgd', 'learning rate', 'convergence'],
        'classification': ['supervised learning', 'label', 'accuracy', 'precision', 'recall'],
        'regression': ['prediction', 'continuous', 'linear', 'polynomial', 'supervised learning'],
        'natural language': ['nlp', 'text processing', 'tokenization', 'embedding', 'language model'],
        'computer vision': ['image', 'cnn', 'object detection', 'segmentation', 'feature extraction']
    };
    
    // Find related concepts for each theme
    themes.forEach(theme => {
        const themeLower = theme.toLowerCase();
        
        // Find direct relations
        let relatedConcepts = [];
        Object.keys(conceptRelations).forEach(key => {
            if (themeLower.includes(key) || conceptRelations[key].some(c => themeLower.includes(c.toLowerCase()))) {
                relatedConcepts.push(...conceptRelations[key]);
            }
        });
        
        // Find prerequisites (concepts mentioned before this one)
        const prerequisites = findPrerequisites(theme, text, wordFreq);
        
        // Find advanced concepts (concepts that build on this)
        const advancedConcepts = findAdvancedConcepts(theme, text, wordFreq, themes);
        
        // Find interdisciplinary connections
        const interdisciplinary = findInterdisciplinaryLinks(theme, text);
        
        // Create link groups
        if (prerequisites.length > 0 || advancedConcepts.length > 0 || relatedConcepts.length > 0) {
            links.push({
                topic: theme,
                prerequisites: [...new Set(prerequisites)].slice(0, 3),
                relatedConcepts: [...new Set(relatedConcepts)].slice(0, 4),
                advancedConcepts: [...new Set(advancedConcepts)].slice(0, 3),
                interdisciplinary: [...new Set(interdisciplinary)].slice(0, 2),
                explanation: generateLinkExplanation(theme, prerequisites, advancedConcepts, relatedConcepts)
            });
        }
    });
    
    // If no specific links found, create general cognitive links
    if (links.length === 0 && themes.length > 0) {
        themes.slice(0, 5).forEach((theme, idx) => {
            if (idx < themes.length - 1) {
                links.push({
                    topic: theme,
                    relatedConcepts: [themes[idx + 1]],
                    prerequisites: [],
                    advancedConcepts: [],
                    interdisciplinary: [],
                    explanation: `Connects to ${themes[idx + 1]} as both are key concepts in this content.`
                });
            }
        });
    }
    
    return links.slice(0, 8); // Limit to top 8 links
}

function findPrerequisites(theme, text, wordFreq) {
    const prerequisites = [];
    const themeLower = theme.toLowerCase();
    const textLower = text.toLowerCase();
    
    // Common prerequisite patterns
    const prereqPatterns = [
        /requires?\s+understanding\s+of\s+([^,\.]+)/gi,
        /based\s+on\s+([^,\.]+)/gi,
        /builds?\s+upon\s+([^,\.]+)/gi,
        /assumes?\s+knowledge\s+of\s+([^,\.]+)/gi,
        /prerequisite[^:]*:\s*([^,\.]+)/gi
    ];
    
    prereqPatterns.forEach(pattern => {
        const matches = text.match(pattern);
        if (matches) {
            matches.forEach(match => {
                const concept = match.replace(/requires?|understanding|of|based|on|builds?|upon|assumes?|knowledge|prerequisite[^:]*:/gi, '').trim();
                if (concept.length > 3 && !themeLower.includes(concept.toLowerCase())) {
                    prerequisites.push(concept);
                }
            });
        }
    });
    
    return prerequisites;
}

function findAdvancedConcepts(theme, text, wordFreq, themes) {
    const advanced = [];
    const themeLower = theme.toLowerCase();
    const textLower = text.toLowerCase();
    
    // Patterns indicating advanced concepts
    const advancedPatterns = [
        new RegExp(`${theme}[^.]*(?:enables?|leads? to|extends? to|advanced|extension|variant)\\s+([^,\.]+)`, 'gi'),
        /(?:advanced|complex|sophisticated|state[-\s]of[-\s]the[-\s]art)\s+([^,\.]+)/gi
    ];
    
    advancedPatterns.forEach(pattern => {
        const matches = text.match(pattern);
        if (matches) {
            matches.forEach(match => {
                const concept = match.replace(theme, '').replace(/enables?|leads? to|extends? to|advanced|complex|sophisticated|state[-\s]of[-\s]the[-\s]art/gi, '').trim();
                if (concept.length > 3 && themes.some(t => concept.toLowerCase().includes(t.toLowerCase()))) {
                    advanced.push(concept);
                }
            });
        }
    });
    
    return advanced;
}

function findInterdisciplinaryLinks(theme, text) {
    const interdisciplinary = [];
    const textLower = text.toLowerCase();
    
    // Interdisciplinary domains
    const domains = ['mathematics', 'statistics', 'physics', 'biology', 'psychology', 'linguistics', 'engineering', 'neuroscience', 'computer science', 'data science'];
    
    domains.forEach(domain => {
        if (textLower.includes(domain) && !theme.toLowerCase().includes(domain)) {
            interdisciplinary.push(domain);
        }
    });
    
    return interdisciplinary;
}

function generateLinkExplanation(topic, prerequisites, advanced, related) {
    const parts = [];
    
    if (prerequisites.length > 0) {
        parts.push(`Requires understanding of ${prerequisites.join(', ')}`);
    }
    
    if (advanced.length > 0) {
        parts.push(`Leads to advanced concepts like ${advanced.join(', ')}`);
    }
    
    if (related.length > 0) {
        parts.push(`Related to ${related.slice(0, 2).join(' and ')}`);
    }
    
    return parts.length > 0 ? parts.join('. ') + '.' : `Core concept that connects multiple topics in this content.`;
}

function extractThemes(text, wordFreq) {
    // Technical terms and important concepts
    const technicalTerms = [
        'neural', 'network', 'learning', 'algorithm', 'model', 'training', 'data',
        'deep', 'convolutional', 'recurrent', 'transformer', 'attention', 'architecture',
        'gradient', 'optimization', 'backpropagation', 'activation', 'layer', 'parameter',
        'classification', 'regression', 'supervised', 'unsupervised', 'reinforcement',
        'computer vision', 'nlp', 'natural language', 'speech', 'recognition',
        'tensor', 'matrix', 'vector', 'feature', 'embedding', 'representation'
    ];
    
    const themes = [];
    const textLower = text.toLowerCase();
    
    technicalTerms.forEach(term => {
        if (textLower.includes(term) && wordFreq[term]) {
            themes.push({
                name: term.charAt(0).toUpperCase() + term.slice(1),
                relevance: wordFreq[term]
            });
        }
    });
    
    // Sort by relevance and take top themes
    themes.sort((a, b) => b.relevance - a.relevance);
    return themes.slice(0, 10).map(t => t.name);
}

// Generate Exam Questions
// function generateExamQuestions(text, coreKnowledge, contextLayer, themes) {
//     const questions = [];
//     const textLower = text.toLowerCase();
    
//     // Question patterns based on core knowledge points
//     coreKnowledge.forEach((point, idx) => {
//         const pointText = point.text.toLowerCase();
        
//         // Definition questions
//         if (pointText.includes('is') || pointText.includes('are') || pointText.includes('defined') || pointText.includes('means')) {
//             const concept = extractMainConcept(point.text);
//             if (concept) {
//                 questions.push({
//                     question: `What is ${concept}? Explain with examples.`,
//                     type: 'definition',
//                     difficulty: 'medium',
//                     topic: concept,
//                     hints: generateHints(point.text, themes)
//                 });
//             }
//         }
        
//         // How/Why questions
//         if (pointText.includes('how') || pointText.includes('why') || pointText.includes('works') || pointText.includes('process')) {
//             const concept = extractMainConcept(point.text);
//             if (concept) {
//                 questions.push({
//                     question: `How does ${concept} work? Describe the process.`,
//                     type: 'process',
//                     difficulty: 'medium',
//                     topic: concept,
//                     hints: generateHints(point.text, themes)
//                 });
//             }
//         }
        
//         // Comparison questions
//         if (pointText.includes('compared') || pointText.includes('difference') || pointText.includes('versus') || pointText.includes('vs')) {
//             const concepts = extractComparisonConcepts(point.text);
//             if (concepts.length >= 2) {
//                 questions.push({
//                     question: `Compare and contrast ${concepts[0]} and ${concepts[1]}. What are the key differences?`,
//                     type: 'comparison',
//                     difficulty: 'hard',
//                     topic: concepts.join(' vs '),
//                     hints: generateHints(point.text, themes)
//                 });
//             }
//         }
        
//         // Application questions
//         if (pointText.includes('used') || pointText.includes('application') || pointText.includes('example') || pointText.includes('case')) {
//             const concept = extractMainConcept(point.text);
//             if (concept) {
//                 questions.push({
//                     question: `What are the real-world applications of ${concept}? Provide specific examples.`,
//                     type: 'application',
//                     difficulty: 'medium',
//                     topic: concept,
//                     hints: generateHints(point.text, themes)
//                 });
//             }
//         }
//     });
    
//     // Generate questions from themes
//     themes.slice(0, 5).forEach(theme => {
//         questions.push({
//             question: `Explain the concept of ${theme}. Why is it important?`,
//             type: 'conceptual',
//             difficulty: 'medium',
//             topic: theme,
//             hints: [`Focus on the definition and key characteristics of ${theme}`, `Discuss its role in the broader context`]
//         });
//     });
    
//     // Generate advanced questions
//     if (themes.length >= 2) {
//         questions.push({
//             question: `How do ${themes[0]} and ${themes[1]} relate to each other? Discuss their interactions.`,
//             type: 'analytical',
//             difficulty: 'hard',
//             topic: `${themes[0]} and ${themes[1]}`,
//             hints: [`Consider how these concepts complement each other`, `Think about practical scenarios where both are used together`]
//         });
//     }
    
//     // Generate practical questions from context layer
//     contextLayer.slice(0, 3).forEach(point => {
//         const concept = extractMainConcept(point.text);
//         if (concept && !questions.some(q => q.topic === concept)) {
//             questions.push({
//                 question: `Describe a practical scenario where ${concept} would be applied. What are the benefits and challenges?`,
//                 type: 'practical',
//                 difficulty: 'medium',
//                 topic: concept,
//                 hints: generateHints(point.text, themes)
//             });
//         }
//     });
    
//     // Remove duplicates and limit to 15 questions
//     const uniqueQuestions = [];
//     const seenQuestions = new Set();
//     questions.forEach(q => {
//         const key = q.question.toLowerCase();
//         if (!seenQuestions.has(key) && uniqueQuestions.length < 15) {
//             seenQuestions.add(key);
//             uniqueQuestions.push(q);
//         }
//     });
    
//     return uniqueQuestions;
// }

function extractMainConcept(text) {
    // Extract the main noun phrase (usually the subject)
    const sentences = text.split(/[.!?]/);
    if (sentences.length > 0) {
        const firstSentence = sentences[0].trim();
        // Look for capitalized terms
        const capitalized = firstSentence.match(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*\b/);
        if (capitalized) {
            return capitalized[0];
        }
        // Look for technical terms after "is" or "are"
        const afterIs = firstSentence.match(/(?:is|are|means|defined as)\s+([A-Z][a-z]+(?:\s+[a-z]+)*)/i);
        if (afterIs) {
            return afterIs[1].split(' ')[0];
        }
        // Extract first meaningful noun phrase
        const words = firstSentence.split(/\s+/);
        if (words.length >= 2) {
            return words.slice(0, 3).join(' ');
        }
    }
    return null;
}

function extractComparisonConcepts(text) {
    const concepts = [];
    // Look for "X vs Y" or "X and Y"
    const vsMatch = text.match(/([A-Z][a-z]+(?:\s+[a-z]+)*)\s+(?:vs|versus|and|compared to)\s+([A-Z][a-z]+(?:\s+[a-z]+)*)/i);
    if (vsMatch) {
        concepts.push(vsMatch[1], vsMatch[2]);
    }
    return concepts;
}

function generateHints(text, themes) {
    const hints = [];
    
    if (themes.length > 0) {
        hints.push(`Consider how this relates to ${themes[0]}`);
    }
    
    if (text.toLowerCase().includes('important') || text.toLowerCase().includes('key') || text.toLowerCase().includes('critical')) {
        hints.push('Focus on the key aspects mentioned in the content');
    }
    
    if (text.toLowerCase().includes('example') || text.toLowerCase().includes('case')) {
        hints.push('Use specific examples to support your answer');
    }
    
    hints.push('Provide a comprehensive answer with clear explanations');
    
    return hints.slice(0, 3);
}

function generateExamples(sentence, fullText) {
    // Extract potential examples or use cases mentioned
    const examples = [];
    const sentenceLower = sentence.toLowerCase();
    
    // Look for example indicators
    if (sentenceLower.includes('example') || sentenceLower.includes('such as') || sentenceLower.includes('including')) {
        // Extract noun phrases after "such as" or "including"
        const afterSuchAs = sentence.match(/(?:such as|including|e\.g\.|for example)[:\s]+([^.]+)/i);
        if (afterSuchAs) {
            const items = afterSuchAs[1].split(/[,;]/).map(i => i.trim()).filter(i => i.length > 5);
            examples.push(...items.slice(0, 3));
        }
    }
    
    // Generate contextual examples if none found
    if (examples.length === 0) {
        if (sentenceLower.includes('neural network')) {
            examples.push('Image classification using CNNs', 'Sentiment analysis with RNNs', 'Object detection in autonomous vehicles');
        } else if (sentenceLower.includes('algorithm') || sentenceLower.includes('model')) {
            examples.push('Real-world application scenarios', 'Industry use cases', 'Practical implementation examples');
        }
    }
    
    return examples.slice(0, 3);
}

// function generateQuestions(sentence, themes) {
//     const questions = [];
//     const sentenceLower = sentence.toLowerCase();
    
//     // Generate contextual questions based on content
//     if (sentenceLower.includes('how') || sentenceLower.includes('method')) {
//         questions.push('How does this method compare to alternative approaches?');
//         questions.push('What are the implementation challenges?');
//     }
    
//     if (sentenceLower.includes('why') || sentenceLower.includes('benefit') || sentenceLower.includes('advantage')) {
//         questions.push('What are the limitations of this approach?');
//         questions.push('When would you choose this over alternatives?');
//     }
    
//     // Generate theme-based questions
//     if (themes.length > 0) {
//         questions.push(`How does this relate to ${themes[0]}?`);
//         questions.push(`What are the practical implications for ${themes[0]}?`);
//     }
    
//     // Default questions
//     if (questions.length === 0) {
//         questions.push('Can you provide more details on this concept?');
//         questions.push('What are the practical applications?');
//         questions.push('How does this connect to related topics?');
//     }
    
//     return questions.slice(0, 3);
// }

// Display Summary
function displaySummary(summary) {
    document.getElementById('resultsSection').style.display = 'block';
    
    // Update stats
    document.getElementById('coreKnowledgeCount').textContent = summary.coreKnowledge.length;
    document.getElementById('contextLayerCount').textContent = summary.contextLayer.length;
    document.getElementById('cognitiveLinksCount').textContent = summary.cognitiveLinks.length;
    //document.getElementById('examQuestionsCount').textContent = summary.examQuestions.length;
    
    // Update tab counts
    document.getElementById('tabCoreCount').textContent = summary.coreKnowledge.length;
    document.getElementById('tabContextCount').textContent = summary.contextLayer.length;
    document.getElementById('tabLinksCount').textContent = summary.cognitiveLinks.length;
    //document.getElementById('tabExamCount').textContent = summary.examQuestions.length;
    
    // Display Core Knowledge Layer
    const coreContainer = document.getElementById('coreKnowledge');
    coreContainer.innerHTML = '';
    summary.coreKnowledge.forEach((point, idx) => {
        coreContainer.appendChild(createPointElement(point, 'core', idx));
    });
    
    // Display Context Layer
    const contextContainer = document.getElementById('contextLayer');
    contextContainer.innerHTML = '';
    summary.contextLayer.forEach((point, idx) => {
        contextContainer.appendChild(createPointElement(point, 'context', idx));
    });
    
    // Display Cognitive Links Layer
    const linksContainer = document.getElementById('cognitiveLinks');
    linksContainer.innerHTML = '';
    summary.cognitiveLinks.forEach((link, idx) => {
        linksContainer.appendChild(createCognitiveLinkElement(link, idx));
    });
    
    // Display Exam Questions
    // const examContainer = document.getElementById('examQuestions');
    // examContainer.innerHTML = '';
    // summary.examQuestions.forEach((question, idx) => {
    //     examContainer.appendChild(createExamQuestionElement(question, idx));
    // });
    
    // Initialize tab switching for summary tabs
    initializeSummaryTabs();
}

// Initialize Summary Tab Switching
function initializeSummaryTabs() {
    const tabButtons = document.querySelectorAll('.summary-tab-btn');
    tabButtons.forEach(btn => {
        btn.addEventListener('click', function() {
            switchSummaryTab(this.dataset.tab);
        });
    });
}

// Switch Summary Tab
function switchSummaryTab(tabName) {
    // Update tab buttons
    document.querySelectorAll('.summary-tab-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    
    // Update tab content
    document.querySelectorAll('.summary-tab-content').forEach(content => {
        const isActive = (
            (tabName === 'core' && content.id === 'tabContentCore') ||
            (tabName === 'context' && content.id === 'tabContentContext') ||
            (tabName === 'links' && content.id === 'tabContentLinks') ||
            (tabName === 'exam' && content.id === 'tabContentExam')
        );
        content.classList.toggle('active', isActive);
    });
}

function createPointElement(point, type, idx) {
    const div = document.createElement('div');
    div.className = `point-item ${type}`;
    
    const header = document.createElement('div');
    header.className = 'point-header';
    
    const text = document.createElement('div');
    text.className = 'point-text';
    text.textContent = point.text;
    
    const expandBtn = document.createElement('button');
    expandBtn.className = 'expand-btn';
    expandBtn.textContent = '▼';
    expandBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const details = div.querySelector('.point-details');
        details.classList.toggle('expanded');
        expandBtn.classList.toggle('expanded');
    });
    
    header.appendChild(text);
    header.appendChild(expandBtn);
    
    const details = document.createElement('div');
    details.className = 'point-details';
    
    if (point.examples && point.examples.length > 0) {
        const examplesDiv = document.createElement('div');
        examplesDiv.className = 'point-examples';
        examplesDiv.innerHTML = '<h4>Examples & Use Cases</h4><ul></ul>';
        point.examples.forEach(example => {
            const li = document.createElement('li');
            li.textContent = example;
            examplesDiv.querySelector('ul').appendChild(li);
        });
        details.appendChild(examplesDiv);
    }
    
// (point.questions && point.questions.length > 0) {
//         con    if st questionsDiv = document.createElement('div');
//         questionsDiv.className = 'point-questions';
//         questionsDiv.innerHTML = '<h4>Related Questions</h4><ul></ul>';
//         point.questions.forEach(question => {
//             const li = document.createElement('li');
//             li.textContent = question;
//             questionsDiv.querySelector('ul').appendChild(li);
//         });
//         details.appendChild(questionsDiv);
//     }
    
    // Add YouTube Resources based on main topic
    const mainTopics = extractMainTopics(point.text);
    if (mainTopics.length > 0) {
        const youtubeDiv = document.createElement('div');
        youtubeDiv.className = 'point-youtube-resources';
        youtubeDiv.innerHTML = '<h4>🎥 YouTube Resources</h4>';
        const youtubeLinksContainer = document.createElement('div');
        youtubeLinksContainer.className = 'point-youtube-links';
        
        // Create YouTube links for main topics (limit to 3 most relevant)
        mainTopics.slice(0, 3).forEach(topic => {
            const youtubeLink = createYouTubeLink(topic, topic);
            youtubeLinksContainer.appendChild(youtubeLink);
        });
        
        youtubeDiv.appendChild(youtubeLinksContainer);
        details.appendChild(youtubeDiv);
    }
    
    div.appendChild(header);
    div.appendChild(details);
    
    return div;
}

// Extract main topics from text for YouTube search
function extractMainTopics(text) {
    const topics = [];
    const textLower = text.toLowerCase();
    
    // Common technical terms and concepts (ordered by specificity - most specific first)
    const technicalTerms = [
        'convolutional neural network', 'recurrent neural network', 'natural language processing',
        'machine learning', 'deep learning', 'artificial intelligence', 'neural network',
        'gradient descent', 'backpropagation', 'attention mechanism', 'transformer',
        'supervised learning', 'unsupervised learning', 'reinforcement learning',
        'computer vision', 'feature extraction', 'data preprocessing',
        'activation function', 'loss function', 'learning rate', 'optimization',
        'overfitting', 'underfitting', 'cross validation', 'classification',
        'regression', 'ensemble', 'random forest', 'support vector machine',
        'decision tree', 'linear regression', 'logistic regression',
        'cnn', 'rnn', 'lstm', 'pca', 'k-means', 'naive bayes'
    ];
    
    // Check for technical terms in the text (prioritize longer/more specific terms)
    const foundTerms = [];
    const foundTermStrings = [];
    technicalTerms.forEach(term => {
        if (textLower.includes(term)) {
            // Capitalize properly
            const capitalized = term.split(' ').map(word => 
                word.charAt(0).toUpperCase() + word.slice(1)
            ).join(' ');
            if (!foundTermStrings.includes(capitalized)) {
                foundTerms.push({ term: capitalized, length: term.length });
                foundTermStrings.push(capitalized);
            }
        }
    });
    
    // Sort by length (longer = more specific) and add to topics
    foundTerms.sort((a, b) => b.length - a.length);
    foundTerms.forEach(item => {
        if (topics.length < 3) {
            topics.push(item.term);
        }
    });
    
    // If no technical terms found, extract key nouns (longer words likely to be concepts)
    if (topics.length === 0) {
        // Look for capitalized phrases (likely proper nouns or important concepts)
        const capitalizedPhrases = text.match(/\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)+\b/g) || [];
        const meaningfulPhrases = capitalizedPhrases.filter(phrase => {
            const words = phrase.toLowerCase().split(' ');
            return !words.some(w => isCommonWord(w)) && phrase.length > 5;
        });
        
        if (meaningfulPhrases.length > 0) {
            topics.push(...meaningfulPhrases.slice(0, 3).map(p => p.trim()));
        } else {
            // Extract single capitalized words that are likely concepts
            const capitalizedWords = text.match(/\b[A-Z][a-z]{4,}\b/g) || [];
            const keyWords = capitalizedWords.filter(word => 
                !isCommonWord(word) && 
                word.length > 4 &&
                !['The', 'This', 'That', 'These', 'Those', 'There', 'Their'].includes(word)
            );
            topics.push(...keyWords.slice(0, 3));
        }
    }
    
    // If still no topics, use first meaningful noun phrase from the text
    if (topics.length === 0) {
        const sentences = text.split(/[.!?]/);
        if (sentences.length > 0) {
            const firstSentence = sentences[0].trim();
            // Extract first meaningful phrase (first 2-4 words)
            const words = firstSentence.split(/\s+/).slice(0, 4);
            if (words.length >= 2) {
                topics.push(words.slice(0, 3).join(' '));
            }
        }
    }
    
    return topics.slice(0, 3); // Return max 3 topics
}

function isCommonWord(word) {
    const commonWords = ['the', 'this', 'that', 'these', 'those', 'there', 'their', 'they', 'them'];
    return commonWords.includes(word.toLowerCase());
}

function createCognitiveLinkElement(link, idx) {
    const div = document.createElement('div');
    div.className = 'cognitive-link-item';
    
    const header = document.createElement('div');
    header.className = 'link-header';
    
    const topicTitle = document.createElement('h4');
    topicTitle.className = 'link-topic';
    topicTitle.textContent = link.topic;
    
    const expandBtn = document.createElement('button');
    expandBtn.className = 'expand-btn';
    expandBtn.textContent = '▼';
    
    header.appendChild(topicTitle);
    header.appendChild(expandBtn);
    
    const details = document.createElement('div');
    details.className = 'link-details';
    
    // Explanation
    const explanation = document.createElement('p');
    explanation.className = 'link-explanation';
    explanation.textContent = link.explanation;
    details.appendChild(explanation);
    
    // YouTube Resources Section
    const youtubeDiv = document.createElement('div');
    youtubeDiv.className = 'link-category youtube-resources';
    const youtubeTitle = document.createElement('h5');
    youtubeTitle.textContent = '🎥 YouTube Resources';
    youtubeDiv.appendChild(youtubeTitle);
    
    const youtubeLinks = document.createElement('div');
    youtubeLinks.className = 'youtube-links';
    
    // Main topic YouTube link
    const mainYoutubeLink = createYouTubeLink(link.topic, 'Search YouTube for: ' + link.topic);
    youtubeLinks.appendChild(mainYoutubeLink);
    
    // Add YouTube links for related concepts if they exist
    if (link.relatedConcepts && link.relatedConcepts.length > 0) {
        link.relatedConcepts.slice(0, 3).forEach(concept => {
            const conceptLink = createYouTubeLink(concept, 'Search: ' + concept);
            conceptLink.style.display = 'block';
            conceptLink.style.marginTop = '8px';
            youtubeLinks.appendChild(conceptLink);
        });
    }
    
    youtubeDiv.appendChild(youtubeLinks);
    details.appendChild(youtubeDiv);
    
    // Prerequisites
    if (link.prerequisites && link.prerequisites.length > 0) {
        const prereqDiv = document.createElement('div');
        prereqDiv.className = 'link-category';
        prereqDiv.innerHTML = '<h5>📖 Prerequisites</h5>';
        const prereqList = document.createElement('ul');
        link.prerequisites.forEach(prereq => {
            const li = document.createElement('li');
            li.textContent = prereq;
            prereqList.appendChild(li);
        });
        prereqDiv.appendChild(prereqList);
        
        // Add dedicated YouTube section for Prerequisites
        const prereqYoutubeDiv = document.createElement('div');
        prereqYoutubeDiv.className = 'category-youtube-section';
        const prereqYoutubeTitle = document.createElement('div');
        prereqYoutubeTitle.className = 'category-youtube-title';
        prereqYoutubeTitle.textContent = '▶️ Learn Prerequisites on YouTube:';
        prereqYoutubeDiv.appendChild(prereqYoutubeTitle);
        const prereqYoutubeLinks = document.createElement('div');
        prereqYoutubeLinks.className = 'category-youtube-links';
        link.prerequisites.forEach(prereq => {
            const youtubeLink = createYouTubeLink(prereq, prereq);
            prereqYoutubeLinks.appendChild(youtubeLink);
        });
        prereqYoutubeDiv.appendChild(prereqYoutubeLinks);
        prereqDiv.appendChild(prereqYoutubeDiv);
        
        details.appendChild(prereqDiv);
    }
    
    // Related Concepts
    if (link.relatedConcepts && link.relatedConcepts.length > 0) {
        const relatedDiv = document.createElement('div');
        relatedDiv.className = 'link-category';
        relatedDiv.innerHTML = '<h5>🔗 Related Concepts</h5>';
        const relatedList = document.createElement('ul');
        link.relatedConcepts.forEach(concept => {
            const li = document.createElement('li');
            li.textContent = concept;
            relatedList.appendChild(li);
        });
        relatedDiv.appendChild(relatedList);
        
        // Add dedicated YouTube section for Related Concepts
        const relatedYoutubeDiv = document.createElement('div');
        relatedYoutubeDiv.className = 'category-youtube-section';
        const relatedYoutubeTitle = document.createElement('div');
        relatedYoutubeTitle.className = 'category-youtube-title';
        relatedYoutubeTitle.textContent = '▶️ Explore Related Topics on YouTube:';
        relatedYoutubeDiv.appendChild(relatedYoutubeTitle);
        const relatedYoutubeLinks = document.createElement('div');
        relatedYoutubeLinks.className = 'category-youtube-links';
        link.relatedConcepts.forEach(concept => {
            const youtubeLink = createYouTubeLink(concept, concept);
            relatedYoutubeLinks.appendChild(youtubeLink);
        });
        relatedYoutubeDiv.appendChild(relatedYoutubeLinks);
        relatedDiv.appendChild(relatedYoutubeDiv);
        
        details.appendChild(relatedDiv);
    }
    
    // Advanced Concepts
    if (link.advancedConcepts && link.advancedConcepts.length > 0) {
        const advancedDiv = document.createElement('div');
        advancedDiv.className = 'link-category';
        advancedDiv.innerHTML = '<h5>🚀 Advanced Concepts</h5>';
        const advancedList = document.createElement('ul');
        link.advancedConcepts.forEach(concept => {
            const li = document.createElement('li');
            li.textContent = concept;
            advancedList.appendChild(li);
        });
        advancedDiv.appendChild(advancedList);
        
        // Add dedicated YouTube section for Advanced Concepts
        const advancedYoutubeDiv = document.createElement('div');
        advancedYoutubeDiv.className = 'category-youtube-section';
        const advancedYoutubeTitle = document.createElement('div');
        advancedYoutubeTitle.className = 'category-youtube-title';
        advancedYoutubeTitle.textContent = '▶️ Master Advanced Topics on YouTube:';
        advancedYoutubeDiv.appendChild(advancedYoutubeTitle);
        const advancedYoutubeLinks = document.createElement('div');
        advancedYoutubeLinks.className = 'category-youtube-links';
        link.advancedConcepts.forEach(concept => {
            const youtubeLink = createYouTubeLink(concept, concept);
            advancedYoutubeLinks.appendChild(youtubeLink);
        });
        advancedYoutubeDiv.appendChild(advancedYoutubeLinks);
        advancedDiv.appendChild(advancedYoutubeDiv);
        
        details.appendChild(advancedDiv);
    }
    
    // Interdisciplinary Links
    if (link.interdisciplinary && link.interdisciplinary.length > 0) {
        const interDiv = document.createElement('div');
        interDiv.className = 'link-category';
        interDiv.innerHTML = '<h5>🌐 Interdisciplinary Links</h5>';
        const interList = document.createElement('ul');
        link.interdisciplinary.forEach(domain => {
            const li = document.createElement('li');
            li.textContent = domain;
            interList.appendChild(li);
        });
        interDiv.appendChild(interList);
        details.appendChild(interDiv);
    }
    
    expandBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        details.classList.toggle('expanded');
        expandBtn.classList.toggle('expanded');
    });
    
    div.appendChild(header);
    div.appendChild(details);
    
    return div;
}

// Create YouTube Search Link
function createYouTubeLink(searchTerm, linkText = null) {
    const encodedTerm = encodeURIComponent(searchTerm + ' tutorial explained');
    const youtubeUrl = `https://www.youtube.com/results?search_query=${encodedTerm}`;
    
    const link = document.createElement('a');
    link.href = youtubeUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.className = 'youtube-link';
    link.innerHTML = `<span class="youtube-icon">▶️</span> ${linkText || searchTerm}`;
    
    return link;
}

// Create Exam Question Element
function createExamQuestionElement(question, idx) {
    const div = document.createElement('div');
    div.className = 'exam-question-item';
    
    const header = document.createElement('div');
    header.className = 'exam-question-header';
    
    const questionNumber = document.createElement('div');
    questionNumber.className = 'question-number';
    questionNumber.textContent = `Q${idx + 1}`;
    
    const questionText = document.createElement('div');
    questionText.className = 'question-text';
    questionText.textContent = question.question;
    
    const metaInfo = document.createElement('div');
    metaInfo.className = 'question-meta';
    
    const typeBadge = document.createElement('span');
    typeBadge.className = `question-type question-type-${question.type}`;
    typeBadge.textContent = question.type.charAt(0).toUpperCase() + question.type.slice(1);
    
    const difficultyBadge = document.createElement('span');
    difficultyBadge.className = `question-difficulty question-difficulty-${question.difficulty}`;
    difficultyBadge.textContent = question.difficulty.charAt(0).toUpperCase() + question.difficulty.slice(1);
    
    metaInfo.appendChild(typeBadge);
    metaInfo.appendChild(difficultyBadge);
    
    const expandBtn = document.createElement('button');
    expandBtn.className = 'expand-btn';
    expandBtn.textContent = '▼';
    
    header.appendChild(questionNumber);
    header.appendChild(questionText);
    header.appendChild(metaInfo);
    header.appendChild(expandBtn);
    
    const details = document.createElement('div');
    details.className = 'question-details';
    
    // Topic
    if (question.topic) {
        const topicDiv = document.createElement('div');
        topicDiv.className = 'question-topic';
        topicDiv.innerHTML = `<strong>Topic:</strong> ${question.topic}`;
        details.appendChild(topicDiv);
    }
    
    // Hints
    if (question.hints && question.hints.length > 0) {
        const hintsDiv = document.createElement('div');
        hintsDiv.className = 'question-hints';
        hintsDiv.innerHTML = '<h5>💡 Answer Hints:</h5><ul></ul>';
        question.hints.forEach(hint => {
            const li = document.createElement('li');
            li.textContent = hint;
            hintsDiv.querySelector('ul').appendChild(li);
        });
        details.appendChild(hintsDiv);
    }
    
    // YouTube link for the topic
    if (question.topic) {
        const youtubeDiv = document.createElement('div');
        youtubeDiv.className = 'question-youtube';
        const youtubeLink = createYouTubeLink(question.topic, `📚 Study ${question.topic} on YouTube`);
        youtubeDiv.appendChild(youtubeLink);
        details.appendChild(youtubeDiv);
    }
    
    expandBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        details.classList.toggle('expanded');
        expandBtn.classList.toggle('expanded');
    });
    
    div.appendChild(header);
    div.appendChild(details);
    
    return div;
}

// Export functionality
document.getElementById('exportBtn').addEventListener('click', () => {
    const summarySection = document.getElementById('resultsSection');
    if (!summarySection || summarySection.style.display === 'none') {
        alert('No summary to export. Please generate a summary first.');
        return;
    }
    
    let exportText = 'AUTO NOTES & SUMMARIZER - EXPORTED SUMMARY\n';
    exportText += '='.repeat(50) + '\n\n';
    
    exportText += '🧠 CORE KNOWLEDGE LAYER\n';
    exportText += '-'.repeat(50) + '\n';
    document.querySelectorAll('#coreKnowledge .point-text').forEach((point, idx) => {
        exportText += `${idx + 1}. ${point.textContent}\n`;
    });
    
    exportText += '\n📚 CONTEXT LAYER\n';
    exportText += '-'.repeat(50) + '\n';
    document.querySelectorAll('#contextLayer .point-text').forEach((point, idx) => {
        exportText += `${idx + 1}. ${point.textContent}\n`;
    });
    
    exportText += '\n🔗 COGNITIVE LINKS LAYER\n';
    exportText += '-'.repeat(50) + '\n';
    document.querySelectorAll('.cognitive-link-item').forEach((linkItem, idx) => {
        const topic = linkItem.querySelector('.link-topic')?.textContent || 'Unknown Topic';
        const explanation = linkItem.querySelector('.link-explanation')?.textContent || '';
        exportText += `\n${idx + 1}. ${topic}\n`;
        exportText += `   ${explanation}\n`;
        
        // Prerequisites
        const linkCategories = linkItem.querySelectorAll('.link-category');
        linkCategories.forEach(category => {
            const h5 = category.querySelector('h5');
            if (h5 && h5.textContent.includes('Prerequisites')) {
                const items = Array.from(category.querySelectorAll('li')).map(li => li.textContent);
                if (items.length > 0) {
                    exportText += `   Prerequisites: ${items.join(', ')}\n`;
                }
            } else if (h5 && h5.textContent.includes('Related Concepts')) {
                const items = Array.from(category.querySelectorAll('li')).map(li => li.textContent);
                if (items.length > 0) {
                    exportText += `   Related Concepts: ${items.join(', ')}\n`;
                }
            } else if (h5 && h5.textContent.includes('Advanced Concepts')) {
                const items = Array.from(category.querySelectorAll('li')).map(li => li.textContent);
                if (items.length > 0) {
                    exportText += `   Advanced Concepts: ${items.join(', ')}\n`;
                }
            } else if (h5 && h5.textContent.includes('Interdisciplinary')) {
                const items = Array.from(category.querySelectorAll('li')).map(li => li.textContent);
                if (items.length > 0) {
                    exportText += `   Interdisciplinary Links: ${items.join(', ')}\n`;
                }
            }
        });
    });
    
    // exportText += '\n📝 IMPORTANT EXAM QUESTIONS\n';
    // exportText += '-'.repeat(50) + '\n';
    // // document.querySelectorAll('.exam-question-item').forEach((questionItem, idx) => {
    // //     const questionText = questionItem.querySelector('.question-text')?.textContent || '';
    // //     const topic = questionItem.querySelector('.question-topic')?.textContent?.replace('Topic:', '').trim() || '';
    // //     const type = questionItem.querySelector('.question-type')?.textContent || '';
    // //     const difficulty = questionItem.querySelector('.question-difficulty')?.textContent || '';
        
    //     exportText += `\n${idx + 1}. ${questionText}\n`;
    //     if (topic) exportText += `   Topic: ${topic}\n`;
    //     if (type) exportText += `   Type: ${type} | Difficulty: ${difficulty}\n`;
        
    //     // Hints
    //     const hints = Array.from(questionItem.querySelectorAll('.question-hints li')).map(li => li.textContent);
    //     if (hints.length > 0) {
    //         exportText += `   Hints:\n`;
    //         hints.forEach((hint, hIdx) => {
    //             exportText += `   ${hIdx + 1}. ${hint}\n`;
    //         });
    //     }
    // });
    
    // Download as text file
    const blob = new Blob([exportText], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `summary_${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
});

