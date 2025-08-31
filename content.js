class FaceGuardContent {
    constructor() {
        this.isChildMode = true;
        this.checkInterval = null;
        this.init();
    }
    
    async init() {
        // Check current mode
        try {
            const response = await chrome.runtime.sendMessage({action: 'getMode'});
            this.isChildMode = response.mode === 'child';
        } catch (error) {
            console.error('Error getting mode in content script:', error);
            this.isChildMode = true; // Default to child mode for safety
        }
        
        if (this.isChildMode) {
            this.startContentMonitoring();
            this.addChildModeIndicator();
        }
    }
    
    startContentMonitoring() {
        // Monitor page content for inappropriate material
        this.checkInterval = setInterval(() => {
            this.checkPageContent();
        }, 5000); // Check every 5 seconds
        
        // Also check when page content changes
        const observer = new MutationObserver(() => {
            this.checkPageContent();
        });
        
        observer.observe(document.body, {
            childList: true,
            subtree: true
        });
        
        // Initial check
        setTimeout(() => this.checkPageContent(), 2000);
    }
    
    async checkPageContent() {
        if (!this.isChildMode) return;
        
        try {
            // Get page text content
            const pageText = document.body.innerText || document.body.textContent || '';
            const pageTitle = document.title || '';
            const url = window.location.href;
            
            // Send to background for analysis
            const response = await chrome.runtime.sendMessage({
                action: 'checkPageContent',
                url: url,
                content: pageText + ' ' + pageTitle
            });
            
            if (response && response.blocked) {
                this.blockCurrentPage('Inappropriate content detected on this page');
            }
            
        } catch (error) {
            console.error('Error checking page content:', error);
        }
    }
    
    blockCurrentPage(reason) {
        // Replace page content with blocked message
        document.body.innerHTML = `
            <div style="
                display: flex;
                justify-content: center;
                align-items: center;
                min-height: 100vh;
                font-family: Arial, sans-serif;
                background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
                margin: 0;
                padding: 20px;
                color: white;
                text-align: center;
            ">
                <div style="
                    background: rgba(255, 255, 255, 0.1);
                    padding: 40px;
                    border-radius: 20px;
                    backdrop-filter: blur(10px);
                    max-width: 500px;
                    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.3);
                ">
                    <div style="font-size: 80px; margin-bottom: 20px;">🛡️</div>
                    <h1 style="margin: 0 0 20px 0; font-size: 28px;">Content Blocked</h1>
                    <p style="margin: 0 0 20px 0; font-size: 16px; opacity: 0.9;">
                        ${reason}
                    </p>
                    <p style="margin: 0 0 30px 0; font-size: 14px; opacity: 0.7;">
                        FaceGuard is protecting your safe browsing experience.
                        Ask a parent to authenticate if you need access to this content.
                    </p>
                    <button onclick="history.back()" style="
                        background: rgba(255, 255, 255, 0.2);
                        color: white;
                        border: 1px solid rgba(255, 255, 255, 0.3);
                        padding: 12px 24px;
                        border-radius: 25px;
                        cursor: pointer;
                        font-size: 14px;
                        margin: 0 10px;
                        transition: all 0.3s ease;
                    " onmouseover="this.style.background='rgba(255, 255, 255, 0.3)'" 
                       onmouseout="this.style.background='rgba(255, 255, 255, 0.2)'">
                        Go Back
                    </button>
                    <button onclick="window.location.href='https://www.google.com'" style="
                        background: rgba(255, 255, 255, 0.2);
                        color: white;
                        border: 1px solid rgba(255, 255, 255, 0.3);
                        padding: 12px 24px;
                        border-radius: 25px;
                        cursor: pointer;
                        font-size: 14px;
                        margin: 0 10px;
                        transition: all 0.3s ease;
                    " onmouseover="this.style.background='rgba(255, 255, 255, 0.3)'" 
                       onmouseout="this.style.background='rgba(255, 255, 255, 0.2)'">
                        Go to Google
                    </button>
                </div>
            </div>
        `;
        
        // Clear the interval to stop further checking
        if (this.checkInterval) {
            clearInterval(this.checkInterval);
        }
    }
    
    addChildModeIndicator() {
        // Add a small indicator that child mode is active
        const indicator = document.createElement('div');
        indicator.innerHTML = '🛡️ Safe Mode';
        indicator.style.cssText = `
            position: fixed;
            top: 10px;
            right: 10px;
            background: rgba(103, 126, 234, 0.9);
            color: white;
            padding: 8px 12px;
            border-radius: 20px;
            font-family: Arial, sans-serif;
            font-size: 12px;
            font-weight: bold;
            z-index: 10000;
            box-shadow: 0 2px 10px rgba(0, 0, 0, 0.3);
            backdrop-filter: blur(10px);
            user-select: none;
            pointer-events: none;
        `;
        
        // Add to page after a small delay to ensure DOM is ready
        setTimeout(() => {
            if (document.body) {
                document.body.appendChild(indicator);
                
                // Fade out after 5 seconds
                setTimeout(() => {
                    indicator.style.transition = 'opacity 1s ease';
                    indicator.style.opacity = '0';
                    setTimeout(() => {
                        if (indicator.parentNode) {
                            indicator.parentNode.removeChild(indicator);
                        }
                    }, 1000);
                }, 5000);
            }
        }, 1000);
    }
}

// Initialize content script
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => new FaceGuardContent());
} else {
    new FaceGuardContent();
}