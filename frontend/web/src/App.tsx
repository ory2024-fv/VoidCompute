import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface TaskData {
  id: string;
  name: string;
  encryptedValue: number;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue: number;
  status: string;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [tasks, setTasks] = useState<TaskData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingTask, setCreatingTask] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newTaskData, setNewTaskData] = useState({ name: "", value: "", description: "" });
  const [selectedTask, setSelectedTask] = useState<TaskData | null>(null);
  const [decryptedValue, setDecryptedValue] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [operationHistory, setOperationHistory] = useState<{action: string, timestamp: number, details: string}[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [stats, setStats] = useState({ total: 0, verified: 0, pending: 0, averageScore: 0 });

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized || fhevmInitializing) return;
      
      try {
        setFhevmInitializing(true);
        console.log('Initializing FHEVM after wallet connection...');
        await initialize();
        console.log('FHEVM initialized successfully');
        addToHistory("FHEVM Initialized", "SDK ready for FHE operations");
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const addToHistory = (action: string, details: string) => {
    setOperationHistory(prev => [{
      action,
      timestamp: Date.now(),
      details
    }, ...prev.slice(0, 9)]);
  };

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setTasks([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const tasksList: TaskData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          tasksList.push({
            id: businessId,
            name: businessData.name,
            encryptedValue: 0,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0,
            status: businessData.isVerified ? "verified" : "pending"
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setTasks(tasksList);
      updateStats(tasksList);
      addToHistory("Data Loaded", `Loaded ${tasksList.length} tasks from blockchain`);
    } catch (e) {
      console.error('Failed to load data:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setTasks([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const updateStats = (taskList: TaskData[]) => {
    const total = taskList.length;
    const verified = taskList.filter(t => t.isVerified).length;
    const pending = total - verified;
    const avgScore = taskList.length > 0 
      ? taskList.reduce((sum, t) => sum + t.publicValue1, 0) / taskList.length 
      : 0;
    
    setStats({ total, verified, pending, averageScore: avgScore });
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create tasks" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createTask = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingTask(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating task with FHE encryption..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Contract not found");
      
      const intValue = parseInt(newTaskData.value) || 0;
      const businessId = `task-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, intValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newTaskData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        Math.floor(Math.random() * 100),
        0,
        newTaskData.description
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Confirming transaction..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Task created successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewTaskData({ name: "", value: "", description: "" });
      addToHistory("Task Created", `Created task: ${newTaskData.name} with FHE encryption`);
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Creation failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingTask(false); 
    }
  };

  const handleDecryptClick = async (taskId: string) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(taskId);
  };

  const decryptData = async (taskId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(taskId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(taskId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(taskId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      addToHistory("Data Decrypted", `Decrypted task ${taskId}: ${clearValue}`);
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Unknown error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const filteredTasks = tasks.filter(task => {
    const matchesSearch = task.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         task.description.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = filterStatus === "all" || task.status === filterStatus;
    return matchesSearch && matchesStatus;
  });

  const handleCheckAvailability = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setTransactionStatus({ visible: true, status: "error", message: "Contract not available" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
        return;
      }
      
      const isAvailable = await contract.isAvailable();
      if (isAvailable) {
        setTransactionStatus({ visible: true, status: "success", message: "Contract is available!" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
        addToHistory("Availability Check", "Contract availability confirmed");
      }
    } catch (e) {
      setTransactionStatus({ visible: true, status: "error", message: "Availability check failed" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Initializing Ghost Computing Pool...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>Ghost Computing Pool</h1>
          <p className="subtitle">FHE-Powered Private Compute Infrastructure</p>
        </div>
        
        <div className="header-actions">
          <button className="history-btn" onClick={() => setShowHistory(!showHistory)}>
            {showHistory ? "Hide History" : "Show History"}
          </button>
          <button onClick={handleCheckAvailability} className="check-btn">
            Check Contract
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
          >
            + New Task
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="dashboard-container">
        <div className="sidebar">
          <div className="stats-panel">
            <h3>Pool Statistics</h3>
            <div className="stat-item">
              <span>Total Tasks</span>
              <strong>{stats.total}</strong>
            </div>
            <div className="stat-item">
              <span>Verified</span>
              <strong>{stats.verified}</strong>
            </div>
            <div className="stat-item">
              <span>Pending</span>
              <strong>{stats.pending}</strong>
            </div>
            <div className="stat-item">
              <span>Avg Score</span>
              <strong>{stats.averageScore.toFixed(1)}</strong>
            </div>
          </div>
          
          <div className="fhe-info-panel">
            <h3>FHE Process</h3>
            <div className="process-step">
              <div className="step-number">1</div>
              <p>Encrypt Integer Data</p>
            </div>
            <div className="process-step">
              <div className="step-number">2</div>
              <p>Submit to Contract</p>
            </div>
            <div className="process-step">
              <div className="step-number">3</div>
              <p>Compute on Encrypted Data</p>
            </div>
            <div className="process-step">
              <div className="step-number">4</div>
              <p>Verify & Decrypt Result</p>
            </div>
          </div>
          
          {showHistory && (
            <div className="history-panel">
              <h3>Recent Operations</h3>
              <div className="history-list">
                {operationHistory.map((op, idx) => (
                  <div key={idx} className="history-item">
                    <span>{op.action}</span>
                    <small>{new Date(op.timestamp).toLocaleTimeString()}</small>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        
        <div className="main-content">
          <div className="controls-bar">
            <div className="search-box">
              <input 
                type="text" 
                placeholder="Search tasks..." 
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            
            <div className="filter-buttons">
              <button 
                className={filterStatus === "all" ? "active" : ""}
                onClick={() => setFilterStatus("all")}
              >
                All
              </button>
              <button 
                className={filterStatus === "pending" ? "active" : ""}
                onClick={() => setFilterStatus("pending")}
              >
                Pending
              </button>
              <button 
                className={filterStatus === "verified" ? "active" : ""}
                onClick={() => setFilterStatus("verified")}
              >
                Verified
              </button>
            </div>
            
            <button 
              onClick={loadData} 
              className="refresh-btn" 
              disabled={isRefreshing}
            >
              {isRefreshing ? "Refreshing..." : "Refresh"}
            </button>
          </div>
          
          <div className="tasks-grid">
            {filteredTasks.length === 0 ? (
              <div className="empty-state">
                <p>No tasks found</p>
                <button 
                  className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  onClick={handleCreateClick}
                >
                  {!isConnected ? "Connect Wallet" : "Create First Task"}
                </button>
              </div>
            ) : (
              filteredTasks.map((task) => (
                <div 
                  className={`task-card ${task.status}`} 
                  key={task.id}
                  onClick={() => setSelectedTask(task)}
                >
                  <div className="task-header">
                    <h4>{task.name}</h4>
                    <span className={`status-badge ${task.status}`}>
                      {task.status}
                    </span>
                  </div>
                  <p className="task-desc">{task.description}</p>
                  <div className="task-meta">
                    <span>Score: {task.publicValue1}</span>
                    <span>{new Date(task.timestamp * 1000).toLocaleDateString()}</span>
                  </div>
                  <div className="task-creator">
                    {task.creator.substring(0, 6)}...{task.creator.substring(38)}
                  </div>
                  {task.isVerified && (
                    <div className="task-verified">
                      ✓ Decrypted: {task.decryptedValue}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
          
          <div className="info-panels">
            <div className="info-panel">
              <h3>Ghost Computing Pool</h3>
              <p>Fully Homomorphic Encryption compute infrastructure. Tasks execute on encrypted data without decryption.</p>
              <ul>
                <li>Encrypted Task Distribution</li>
                <li>Homomorphic Verification</li>
                <li>Private Settlement</li>
                <li>Node Reputation</li>
              </ul>
            </div>
            
            <div className="info-panel">
              <h3>FHE Workflow</h3>
              <div className="workflow">
                <div className="workflow-step">
                  <div className="step-icon">🔐</div>
                  <div className="step-content">
                    <strong>Encrypt</strong>
                    <p>Task data encrypted client-side</p>
                  </div>
                </div>
                <div className="workflow-step">
                  <div className="step-icon">⚡</div>
                  <div className="step-content">
                    <strong>Compute</strong>
                    <p>Process encrypted data on nodes</p>
                  </div>
                </div>
                <div className="workflow-step">
                  <div className="step-icon">✓</div>
                  <div className="step-content">
                    <strong>Verify</strong>
                    <p>Validate computation integrity</p>
                  </div>
                </div>
                <div className="workflow-step">
                  <div className="step-icon">💰</div>
                  <div className="step-content">
                    <strong>Settle</strong>
                    <p>Private settlement on-chain</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <ModalCreateTask 
          onSubmit={createTask} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingTask} 
          taskData={newTaskData} 
          setTaskData={setNewTaskData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedTask && (
        <TaskDetailModal 
          task={selectedTask} 
          onClose={() => { 
            setSelectedTask(null); 
            setDecryptedValue(null); 
          }} 
          decryptedValue={decryptedValue} 
          setDecryptedValue={setDecryptedValue} 
          isDecrypting={isDecrypting || fheIsDecrypting} 
          decryptData={() => handleDecryptClick(selectedTask.id)}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const ModalCreateTask: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  taskData: any;
  setTaskData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, taskData, setTaskData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    if (name === 'value') {
      const intValue = value.replace(/[^\d]/g, '');
      setTaskData({ ...taskData, [name]: intValue });
    } else {
      setTaskData({ ...taskData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-task-modal">
        <div className="modal-header">
          <h2>Create FHE Task</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE Encryption Required</strong>
            <p>Task value will be encrypted with FHE before submission</p>
          </div>
          
          <div className="form-group">
            <label>Task Name *</label>
            <input 
              type="text" 
              name="name" 
              value={taskData.name} 
              onChange={handleChange} 
              placeholder="Enter task name..." 
            />
          </div>
          
          <div className="form-group">
            <label>Encrypted Value (Integer) *</label>
            <input 
              type="number" 
              name="value" 
              value={taskData.value} 
              onChange={handleChange} 
              placeholder="Enter integer value..." 
              step="1"
              min="0"
            />
            <div className="hint">Will be FHE encrypted client-side</div>
          </div>
          
          <div className="form-group">
            <label>Description *</label>
            <textarea 
              name="description" 
              value={taskData.description} 
              onChange={handleChange} 
              placeholder="Task description..." 
              rows={3}
            />
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !taskData.name || !taskData.value || !taskData.description} 
            className="submit-btn"
          >
            {creating || isEncrypting ? "Encrypting..." : "Create Task"}
          </button>
        </div>
      </div>
    </div>
  );
};

const TaskDetailModal: React.FC<{
  task: TaskData;
  onClose: () => void;
  decryptedValue: number | null;
  setDecryptedValue: (value: number | null) => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ task, onClose, decryptedValue, setDecryptedValue, isDecrypting, decryptData, isConnected, isFhevmInitialized }) => {
  const handleDecrypt = async () => {
    if (!isConnected || !isFhevmInitialized) return;
    
    if (decryptedValue !== null) { 
      setDecryptedValue(null); 
      return; 
    }
    
    const decrypted = await decryptData();
    if (decrypted !== null) {
      setDecryptedValue(decrypted);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="task-detail-modal">
        <div className="modal-header">
          <h2>Task Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="task-info">
            <div className="info-item">
              <span>Task Name:</span>
              <strong>{task.name}</strong>
            </div>
            <div className="info-item">
              <span>Creator:</span>
              <strong>{task.creator.substring(0, 6)}...{task.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Created:</span>
              <strong>{new Date(task.timestamp * 1000).toLocaleString()}</strong>
            </div>
            <div className="info-item">
              <span>Public Score:</span>
              <strong>{task.publicValue1}</strong>
            </div>
          </div>
          
          <div className="data-section">
            <h3>Encrypted Data</h3>
            <div className="data-display">
              <div className="data-label">Encrypted Value:</div>
              <div className="data-value">
                {task.isVerified && task.decryptedValue ? 
                  `${task.decryptedValue} (Verified)` : 
                  decryptedValue !== null ? 
                  `${decryptedValue} (Local)` : 
                  "🔐 FHE Encrypted"
                }
              </div>
              {!isConnected ? (
                <button 
                  className="decrypt-btn disabled"
                  title="Connect wallet to decrypt"
                >
                  Connect Wallet
                </button>
              ) : !isFhevmInitialized ? (
                <button 
                  className="decrypt-btn disabled"
                  title="FHEVM initializing"
                >
                  Initializing...
                </button>
              ) : (
                <button 
                  className={`decrypt-btn ${(task.isVerified || decryptedValue !== null) ? 'decrypted' : ''}`}
                  onClick={handleDecrypt} 
                  disabled={isDecrypting}
                >
                  {isDecrypting ? (
                    "Decrypting..."
                  ) : task.isVerified ? (
                    "✅ Verified"
                  ) : decryptedValue !== null ? (
                    "🔄 Re-verify"
                  ) : (
                    "🔓 Decrypt"
                  )}
                </button>
              )}
            </div>
          </div>
          
          <div className="description-section">
            <h3>Description</h3>
            <p>{task.description}</p>
          </div>
          
          {(task.isVerified || decryptedValue !== null) && (
            <div className="result-section">
              <h3>Decryption Result</h3>
              <div className="result-card">
                <div className="result-value">
                  {task.isVerified ? task.decryptedValue : decryptedValue}
                </div>
                <div className="result-label">
                  {task.isVerified ? "On-chain Verified" : "Locally Decrypted"}
                </div>
              </div>
            </div>
          )}
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          {!task.isVerified && isConnected && isFhevmInitialized && (
            <button 
              onClick={handleDecrypt} 
              disabled={isDecrypting}
              className="verify-btn"
            >
              {isDecrypting ? "Verifying..." : "Verify on-chain"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;