class FaceGuard {
    constructor() {
        this.isModelLoaded = false;
        this.registeredFaceDescriptor = null;
        this.currentStream = null;
        this.recognitionThreshold = 0.6; // Lower = more strict
        
        this.init();
    }
    
    async init() {
        await this.loadModels();
        await this.loadStoredData();
        this.setupEventListeners();
        this.updateUI();
    }
    
    async loadModels() {
        try {
            document.getElementById('setup-status').textContent = 'Loading AI models...';
            
            // Multiple CDN URLs to try in order
            const MODEL_URLS = [
                'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@latest/model/',
                'https://raw.githubusercontent.com/justadudewhohacks/face-api.js/master/weights/',
                'https://cdnjs.cloudflare.com/ajax/libs/face-api.js/0.22.2/models/',
                'https://unpkg.com/@vladmandic/face-api/model/'
            ];
            
            let modelsLoaded = false;
            let lastError = null;
            
            for (const MODEL_URL of MODEL_URLS) {
                try {
                    console.log(`Trying to load models from: ${MODEL_URL}`);
                    document.getElementById('setup-status').textContent = `Loading AI models from ${MODEL_URL.split('/')[2]}...`;
                    
                    await Promise.all([
                        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
                        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
                        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL)
                    ]);
                    
                    modelsLoaded = true;
                    console.log(`Face API models loaded successfully from: ${MODEL_URL}`);
                    document.getElementById('setup-status').textContent = 'AI models loaded successfully!';
                    break;
                    
                } catch (error) {
                    console.warn(`Failed to load from ${MODEL_URL}:`, error);
                    lastError = error;
                    continue;
                }
            }
            
            if (!modelsLoaded) {
                throw new Error(`All model URLs failed. Last error: ${lastError?.message}`);
            }
            
            this.isModelLoaded = true;
            
        } catch (error) {
            console.error('Error loading models:', error);
            document.getElementById('setup-status').innerHTML = error.message + '<br>Please check your internet connection and try again.';
        }
    }
    
    async loadStoredData() {
        try {
            const result = await chrome.storage.local.get(['registeredFace', 'blockedSites', 'currentMode']);
            
            if (result.registeredFace) {
                this.registeredFaceDescriptor = new Float32Array(result.registeredFace);
            }
            
            if (result.blockedSites) {
                this.updateBlockedSitesList(result.blockedSites);
            }
            
            this.currentMode = result.currentMode || 'child';
        } catch (error) {
            console.error('Error loading stored data:', error);
        }
    }
    
    setupEventListeners() {
        // Setup buttons
        document.getElementById('start-setup').addEventListener('click', () => this.startSetupCamera());
        document.getElementById('register-face').addEventListener('click', () => this.registerFace());
        document.getElementById('start-auth').addEventListener('click', () => this.startAuthentication());
        document.getElementById('switch-to-child').addEventListener('click', () => this.switchToChildMode());
        document.getElementById('switch-to-child-parent').addEventListener('click', () => this.switchToChildMode());
        document.getElementById('request-parent-auth').addEventListener('click', () => this.showAuthSection());
        document.getElementById('add-blocked-site').addEventListener('click', () => this.addBlockedSite());
        document.getElementById('clear-all-data').addEventListener('click', () => this.clearAllData());
        
        // Enter key for adding blocked sites
        document.getElementById('new-blocked-site').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                this.addBlockedSite();
            }
        });
    }
    
    async updateUI() {
        const status = document.getElementById('status');
        const statusDetails = document.getElementById('status-details');
        const currentMode = document.getElementById('current-mode');
        
        // Get current mode from background script
        console.log("updating ui")
        try {
            const response = await chrome.runtime.sendMessage({action: 'getMode'});
            this.currentMode = response.mode || 'child';
            console.log(this.currentMode +" current mode."+ response.mode) 
        } catch (error) {
            console.error('Error getting mode:', error);
            this.currentMode = 'child';
        }
        
        if (!this.registeredFaceDescriptor) {
            // Show setup
            document.getElementById('setup-section').style.display = 'block';
            document.getElementById('auth-section').style.display = 'none';
            document.getElementById('parent-controls').style.display = 'none';
            document.getElementById('child-info').style.display = 'none';
            
            currentMode.textContent = 'Setup Required';
            statusDetails.textContent = 'Please register parent face';
            status.className = 'status';
        } else if (this.currentMode === 'parent') {
            // Parent mode
            document.getElementById('setup-section').style.display = 'none';
            document.getElementById('auth-section').style.display = 'none';
            document.getElementById('parent-controls').style.display = 'block';
            document.getElementById('child-info').style.display = 'none';
            
            currentMode.textContent = '🔓 Parent Mode Active';
            statusDetails.textContent = 'Unrestricted browsing enabled';
            status.className = 'status parent-mode';
        } else {
            // Child mode
            document.getElementById('setup-section').style.display = 'none';
            document.getElementById('auth-section').style.display = 'none';
            document.getElementById('parent-controls').style.display = 'none';
            document.getElementById('child-info').style.display = 'block';
            
            currentMode.textContent = '🔒 Child Mode Active';
            statusDetails.textContent = 'Safe browsing enforced';
            status.className = 'status child-mode';
        }
    }
    
    async startSetupCamera() {
        if (!this.isModelLoaded) {
            alert('AI models are still loading. Please wait...');
            return;
        }
        
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ video: true });
            const video = document.getElementById('setup-video');
            video.srcObject = stream;
            this.currentStream = stream;
            
            document.getElementById('setup-status').textContent = 'Camera ready. Position your face in view and click Register Face.';
            document.getElementById('register-face').disabled = false;
        } catch (error) {
            console.error('Error accessing camera:', error);
            document.getElementById('setup-status').textContent =   error+ ' Camera access denied. Please allow camera permissions.';
        }
    }
    
    async registerFace() {
        const video = document.getElementById('setup-video');
        const statusDiv = document.getElementById('setup-status');
        
        try {
            statusDiv.textContent = 'Detecting face...';
            statusDiv.className = 'recognition-status info';
            
            const detections = await faceapi
                .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions())
                .withFaceLandmarks()
                .withFaceDescriptor();
                
            if (!detections) {
                statusDiv.textContent = 'No face detected. Please ensure your face is visible and well-lit.';
                statusDiv.className = 'recognition-status error';
                return;
            }
            
            // Store the face descriptor
            this.registeredFaceDescriptor = detections.descriptor;
            await chrome.storage.local.set({
                registeredFace: Array.from(detections.descriptor)
            });
            
            statusDiv.textContent = 'Face registered successfully! You can now use FaceGuard.';
            statusDiv.className = 'recognition-status success';
            
            // Stop camera
            if (this.currentStream) {
                this.currentStream.getTracks().forEach(track => track.stop());
                this.currentStream = null;
            }
            
            // Update UI after short delay
            setTimeout(() => {
                this.updateUI();
            }, 2000);
            
        } catch (error) {
            console.error('Error registering face:', error);
            statusDiv.textContent = 'Error registering face. Please try again.';
            statusDiv.className = 'recognition-status error';
        }
    }
    
    showAuthSection() {
        document.getElementById('setup-section').style.display = 'none';
        document.getElementById('auth-section').style.display = 'block';
        document.getElementById('parent-controls').style.display = 'none';
        document.getElementById('child-info').style.display = 'none';
    }
    
    async startAuthentication() {
        if (!this.isModelLoaded || !this.registeredFaceDescriptor) {
            alert('System not ready for authentication.');
            return;
        }
        
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ video: true });
            const video = document.getElementById('auth-video');
            video.srcObject = stream;
            this.currentStream = stream;
            
            const statusDiv = document.getElementById('auth-status');
            statusDiv.textContent = 'Look at the camera for authentication...';
            statusDiv.className = 'recognition-status info';
            
            // Wait a moment for video to start
            setTimeout(() => {
                this.performAuthentication();
            }, 1000);
            
        } catch (error) {
            console.error('Error accessing camera:', error);
            document.getElementById('auth-status').textContent = 'Camera access denied.';
        }
    }
    
    async performAuthentication() {
        const video = document.getElementById('auth-video');
        const statusDiv = document.getElementById('auth-status');
        
        try {
            const detections = await faceapi
                .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions())
                .withFaceLandmarks()
                .withFaceDescriptor();
                
            if (!detections) {
                statusDiv.textContent = 'No face detected. Please ensure your face is visible.';
                statusDiv.className = 'recognition-status error';
                return;
            }
            
            // Compare with registered face
            const distance = faceapi.euclideanDistance(this.registeredFaceDescriptor, detections.descriptor);
            console.log('Face recognition distance:', distance);
            console.log("setting to parent mode")
            if (distance < this.recognitionThreshold) {
                statusDiv.textContent = 'Authentication successful! Welcome parent.';
                statusDiv.className = 'recognition-status success';
                
                // Switch to parent mode
                await chrome.runtime.sendMessage({action: 'setMode', mode: 'parent'});
                this.currentMode = 'parent';
                            console.log("setting to parent mode : " + this.currentMode)

                
                // Stop camera
                if (this.currentStream) {
                    this.currentStream.getTracks().forEach(track => track.stop());
                    this.currentStream = null;
                }
                
                setTimeout(() => {
                    this.updateUI();
                }, 1500);
                
            } else {
                statusDiv.textContent = 'Authentication failed. Face not recognized.';
                statusDiv.className = 'recognition-status error';
            }
            
        } catch (error) {
            console.error('Error during authentication:', error);
            statusDiv.textContent = 'Authentication error. Please try again.';
            statusDiv.className = 'recognition-status error';
        }
    }
    
    async switchToChildMode() {
        await chrome.runtime.sendMessage({action: 'setMode', mode: 'child'});
        this.currentMode = 'child';
        
        // Stop camera if running
        if (this.currentStream) {
            this.currentStream.getTracks().forEach(track => track.stop());
            this.currentStream = null;
        }
        
        this.updateUI();
    }
    
    async addBlockedSite() {
        const input = document.getElementById('new-blocked-site');
        const site = input.value.trim().toLowerCase();
        
        if (!site) return;
        
        // Clean up the URL
        const cleanSite = site.replace(/^https?:\/\//, '').replace(/^www\./, '');
        
        try {
            const result = await chrome.storage.local.get(['blockedSites']);
            const blockedSites = result.blockedSites || [];
            
            if (!blockedSites.includes(cleanSite)) {
                blockedSites.push(cleanSite);
                await chrome.storage.local.set({blockedSites});
                
                // Update blocking rules
                await chrome.runtime.sendMessage({action: 'updateBlockingRules', sites: blockedSites});
                
                this.updateBlockedSitesList(blockedSites);
                input.value = '';
            }
        } catch (error) {
            console.error('Error adding blocked site:', error);
        }
    }
    
    updateBlockedSitesList(sites) {
        const listDiv = document.getElementById('blocked-sites-list');
        
        if (!sites || sites.length === 0) {
            listDiv.innerHTML = '<div>No blocked sites added yet</div>';
            return;
        }
        
        listDiv.innerHTML = sites.map(site => 
            `<div>🚫 ${site} <button onclick="faceGuard.removeBlockedSite('${site}')" style="margin-left: 10px; padding: 2px 6px;">Remove</button></div>`
        ).join('');
    }
    
    async removeBlockedSite(site) {
        try {
            const result = await chrome.storage.local.get(['blockedSites']);
            const blockedSites = result.blockedSites || [];
            const updatedSites = blockedSites.filter(s => s !== site);
            
            await chrome.storage.local.set({blockedSites: updatedSites});
            await chrome.runtime.sendMessage({action: 'updateBlockingRules', sites: updatedSites});
            
            this.updateBlockedSitesList(updatedSites);
        } catch (error) {
            console.error('Error removing blocked site:', error);
        }
    }
    
    async clearAllData() {
        if (confirm('This will reset all FaceGuard data. Are you sure?')) {
            await chrome.storage.local.clear();
            await chrome.runtime.sendMessage({action: 'clearAll'});
            
            this.registeredFaceDescriptor = null;
            this.currentMode = 'child';
            
            // Stop camera if running
            if (this.currentStream) {
                this.currentStream.getTracks().forEach(track => track.stop());
                this.currentStream = null;
            }
            
            this.updateUI();
        }
    }
}

let faceGuard;
document.addEventListener('DOMContentLoaded', () => {
    faceGuard = new FaceGuard();
});

window.addEventListener('beforeunload', () => {
    if (faceGuard && faceGuard.currentStream) {
        faceGuard.currentStream.getTracks().forEach(track => track.stop());
    }
});
chrome.tabs.create({ url: chrome.runtime.getURL("popup.html") });