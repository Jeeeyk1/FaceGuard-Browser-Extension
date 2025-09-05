class FaceGuardBackground {
    constructor() {
        this.currentMode = 'child';
        this.defaultBlockedSites = [
            'pornhub.com',
            'xvideos.com', 
            'xnxx.com',
            'xhamster.com',
            'redtube.com',
            'youporn.com',
            'instagram.com'
        ];
        
        // Whitelist of sites that should NEVER be blocked
        this.whitelistedSites = [
            'google.com', 'youtube.com', 'gmail.com', 'docs.google.com',
            'chatgpt.com', 'openai.com', 'claude.ai', 'anthropic.com',
            'wikipedia.org', 'github.com', 'stackoverflow.com',
            'microsoft.com', 'office.com', 'teams.microsoft.com',
            'apple.com', 'icloud.com', 'amazon.com', 'netflix.com',
            'spotify.com', 'zoom.us', 'discord.com', 'slack.com',
            'khanacademy.org', 'coursera.org', 'edx.org', 'udemy.com',
            'nationalgeographic.com', 'nasa.gov', 'cnn.com', 'bbc.com',
            'nytimes.com', 'washingtonpost.com', 'reuters.com'
        ];
        
        this.init();
    }
    
    async init() {
        // Load stored mode
        try {
            const result = await chrome.storage.local.get(['currentMode', 'blockedSites']);
            this.currentMode = result.currentMode || 'child';
            
            // Initialize default blocked sites if none exist
            if (!result.blockedSites) {
                await chrome.storage.local.set({blockedSites: this.defaultBlockedSites});
                await this.updateBlockingRules(this.defaultBlockedSites);
            } else {
                await this.updateBlockingRules(result.blockedSites);
            }
            
        } catch (error) {
            console.error('Error loading background data:', error);
        }
        



        chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
            if (changeInfo.status === 'complete' && this.currentMode === 'child') {
                this.checkAndBlockIfNecessary(tab);
            }
        });
        
        console.log('FaceGuard Background initialized. Mode:', this.currentMode);
    }
    
    
   async handleMessage(request, sender, sendResponse) {
    try {
        switch (request.action) {
            case 'getMode':
                sendResponse({mode: this.currentMode});
                break;
            case 'setMode':
                await this.setMode(request.mode);
                sendResponse({success: true});
                break;
            case 'updateBlockingRules':
                await this.updateBlockingRules(request.sites);
                sendResponse({success: true});
                break;
            case 'clearAll':
                await this.clearAllData();
                sendResponse({success: true});
                break;
            case 'checkPageContent':
                const isBlocked = await this.checkPageContent(request.url, request.content);
                sendResponse({blocked: isBlocked});
                break;
            default:
                sendResponse({error: 'Unknown action'});
        }
    } catch (error) {
        console.error('Error handling message:', error);
        sendResponse({error: error.message});
    }
    // No need to return anything here
}
// ...existing code...
    
    async setMode(mode) {
        this.currentMode = mode;
        await chrome.storage.local.set({currentMode: mode});

        console.log(mode === 'child' ? 'Switched to Child Mode' : 'Switched to Parent Mode');
        // Update blocking rules based on mode
        if (mode === 'child') {
            const result = await chrome.storage.local.get(['blockedSites']);
            const blockedSites = result.blockedSites || this.defaultBlockedSites;
            await this.updateBlockingRules(blockedSites);
        } else {
            // Parent mode - remove all blocking rules
            await this.updateBlockingRules([]);
        }
        
        console.log('Mode switched to:', mode);
    }
    
    async updateBlockingRules(sites) {
        try {
            // Clear existing rules
            const existingRules = await chrome.declarativeNetRequest.getDynamicRules();
            if (existingRules.length > 0) {
                await chrome.declarativeNetRequest.updateDynamicRules({
                    removeRuleIds: existingRules.map(rule => rule.id)
                });
            }
            
            // Add new rules only in child mode
            if (this.currentMode === 'child' && sites.length > 0) {
                const newRules = [];
                let ruleId = 1;
                
                sites.forEach(site => {
                    const cleanSite = site.toLowerCase().replace(/^www\./, '');
                    
                    // Skip if site is whitelisted
                    const isWhitelisted = this.whitelistedSites.some(whitelistedSite => {
                        const cleanWhitelistedSite = whitelistedSite.toLowerCase().replace(/^www\./, '');
                        return cleanSite === cleanWhitelistedSite || cleanSite.endsWith('.' + cleanWhitelistedSite);
                    });
                    
                    if (isWhitelisted) {
                        console.log(`Skipping whitelisted site: ${site}`);
                        return;
                    }
                    
                    // Rule for exact domain match
                    newRules.push({
                        id: ruleId++,
                        priority: 1,
                        action: {
                            type: 'redirect',
                            redirect: {
                                extensionPath: '/blocked.html'
                            }
                        },
                        condition: {
                            urlFilter: `*://${cleanSite}/*`,
                            resourceTypes: ['main_frame']
                        }
                    });
                    
                    // Rule for www version
                    if (!site.startsWith('www.')) {
                        newRules.push({
                            id: ruleId++,
                            priority: 1,
                            action: {
                                type: 'redirect',
                                redirect: {
                                    extensionPath: '/blocked.html'
                                }
                            },
                            condition: {
                                urlFilter: `*://www.${cleanSite}/*`,
                                resourceTypes: ['main_frame']
                            }
                        });
                    }
                });
                
                await chrome.declarativeNetRequest.updateDynamicRules({
                    addRules: newRules
                });
                
                console.log(`Added ${newRules.length} precise blocking rules for child mode`);
            }
            
        } catch (error) {
            console.error('Error updating blocking rules:', error);
        }
    }
    
    async checkAndBlockIfNecessary(tab) {
        if (this.currentMode !== 'child' || !tab.url) return;
        
        try {
            const url = new URL(tab.url);
            const hostname = url.hostname.toLowerCase().replace(/^www\./, '');
            
            // Check whitelist first - never block whitelisted sites
            const isWhitelisted = this.whitelistedSites.some(whitelistedSite => {
                const cleanWhitelistedSite = whitelistedSite.toLowerCase().replace(/^www\./, '');
                return hostname === cleanWhitelistedSite || hostname.endsWith('.' + cleanWhitelistedSite);
            });
            
            if (isWhitelisted) {
                return; // Don't block whitelisted sites
            }
            
            const result = await chrome.storage.local.get(['blockedSites']);
            const blockedSites = result.blockedSites || this.defaultBlockedSites;
            
            // Only block if hostname exactly matches or is a subdomain of blocked site
            const shouldBlock = blockedSites.some(blockedSite => {
                const cleanBlockedSite = blockedSite.toLowerCase().replace(/^www\./, '');
                
                // Exact match
                if (hostname === cleanBlockedSite) return true;
                
                // Subdomain match (e.g., m.reddit.com blocked by reddit.com)
                if (hostname.endsWith('.' + cleanBlockedSite)) return true;
                
                return false;
            });
            
            if (shouldBlock) {
                // Redirect to blocked page
                chrome.tabs.update(tab.id, {
                    url: chrome.runtime.getURL('blocked.html')
                });
            }
            
        } catch (error) {
            console.error('Error checking tab for blocking:', error);
        }
    }
    
    async checkPageContent(url, content) {
        if (this.currentMode !== 'child') return false;
        
        // Use the same whitelist as defined in constructor
        try {
            const urlObj = new URL(url);
            const hostname = urlObj.hostname.toLowerCase().replace(/^www\./, '');
            
            // Check if site is whitelisted
            const isWhitelisted = this.whitelistedSites.some(whitelistedSite => {
                const cleanWhitelistedSite = whitelistedSite.toLowerCase().replace(/^www\./, '');
                return hostname === cleanWhitelistedSite || hostname.endsWith('.' + cleanWhitelistedSite);
            });
            
            if (isWhitelisted) {
                return false; // Never block whitelisted sites based on content
            }
            
            // Only do very specific keyword filtering on non-whitelisted sites
            const explicitKeywords = [
                'explicit pornographic content', 'hardcore adult material', 
                'xxx explicit videos', 'adult pornography site'
            ];
            
            const contentLower = content.toLowerCase();
            return explicitKeywords.some(keyword => 
                contentLower.includes(keyword)
            );
        } catch (error) {
            console.error('Error in content check:', error);
            return false; // Don't block on error
        }
    }
    
    async clearAllData() {
        this.currentMode = 'child';
        await chrome.storage.local.clear();
        
        // Clear all dynamic rules
        const existingRules = await chrome.declarativeNetRequest.getDynamicRules();
        if (existingRules.length > 0) {
            await chrome.declarativeNetRequest.updateDynamicRules({
                removeRuleIds: existingRules.map(rule => rule.id)
            });
        }
        
        // Reinitialize with defaults
        await chrome.storage.local.set({
            blockedSites: this.defaultBlockedSites,
            currentMode: 'child'
        });
        await this.updateBlockingRules(this.defaultBlockedSites);
        
        console.log('FaceGuard data cleared and reset to defaults');
    }
}


const faceGuardBackground = new FaceGuardBackground();

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    Promise.resolve(faceGuardBackground.handleMessage(request, sender, sendResponse))
        .catch(error => {
            console.error('Error in message handler:', error);
            sendResponse({error: error.message});
        });
    return true;
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status === 'complete' && faceGuardBackground.currentMode === 'child') {
        faceGuardBackground.checkAndBlockIfNecessary(tab);
    }
});

console.log('FaceGuard Background initialized. Mode:', faceGuardBackground.currentMode);