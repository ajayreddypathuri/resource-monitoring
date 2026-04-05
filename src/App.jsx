import React, { useState, useEffect, Suspense, useRef } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { useGLTF, Html, OrbitControls, Environment } from '@react-three/drei'
import gsap from 'gsap'
import * as THREE from 'three'
import { ref, onValue, update } from 'firebase/database'
import { db } from './firebase'

// -------- CAMERA CONTROLLER --------
function CameraController({ targetPosition }) {
  const { camera, controls } = useThree()

  useEffect(() => {
    if (targetPosition) {
      const targetVec = new THREE.Vector3(...targetPosition)
      const newCamPos = targetVec.clone().add(new THREE.Vector3(3, 4, 3))

      gsap.to(camera.position, {
        x: newCamPos.x,
        y: newCamPos.y,
        z: newCamPos.z,
        duration: 2.5,
        ease: "power3.out"
      })

      if (controls) {
        gsap.to(controls.target, {
          x: targetVec.x,
          y: targetVec.y,
          z: targetVec.z,
          duration: 2.5,
          onUpdate: () => controls.update()
        })
      }
    }
  }, [targetPosition, camera, controls])

  return null
}

// -------- BUILDING MODEL --------
function BuildingModel({ onRoomSelect, onRoomsChange }) {
  const { nodes } = useGLTF('/building.glb')

  const roomTags = nodes
    ? Object.values(nodes).filter(n => n.name && n.name.startsWith('TAG_'))
    : []

  useEffect(() => {
    if (onRoomsChange && roomTags.length > 0) {
      const rooms = roomTags.map(tag => ({
        id: tag.name,
        label: tag.name.replace('TAG_Room_', ''),
        position: [tag.position.x, tag.position.y, tag.position.z]
      }))
      onRoomsChange(rooms)
    }
  }, [onRoomsChange, roomTags])

  return (
    <group>
      <primitive object={nodes.Scene || nodes[Object.keys(nodes)[0]]} />

      {roomTags.map(tag => (
        <Html
          key={tag.name}
          position={[tag.position.x, tag.position.y, tag.position.z]}
          center
        >
          <div
            onClick={(e) => {
              e.stopPropagation()
              onRoomSelect(tag.name, [
                tag.position.x,
                tag.position.y,
                tag.position.z
              ])
            }}
            style={{
              background: '#007bff',
              color: 'white',
              padding: '8px 12px',
              borderRadius: '20px',
              cursor: 'pointer'
            }}
          >
            {tag.name.replace('TAG_Room_', '')}
          </div>
        </Html>
      ))}
    </group>
  )
}

// -------- MAIN APP --------
export default function App() {

  const [selectedRoomId, setSelectedRoomId] = useState(null)
  const [selectedRoomName, setSelectedRoomName] = useState(null)
  const [targetLocation, setTargetLocation] = useState(null)
  const [roomList, setRoomList] = useState([])
  const [roomEnergyHistory, setRoomEnergyHistory] = useState(null)

  const sensorDeviceId = 'TAG_SM001'
  const sensorDeviceName = 'SM Lab'

  const [presence, setPresence] = useState(0)
  const [powerState, setPowerState] = useState(false)
  const [autoMode, setAutoMode] = useState(true)
  const [statusMessage, setStatusMessage] = useState("System Idle")
  const [isDarkMode, setIsDarkMode] = useState(true)

  const [sensorData, setSensorData] = useState({})
  const [selectedHour, setSelectedHour] = useState(null)


  const lastMovementTime = useRef(null)

  // -------- FIREBASE LISTENER --------
  useEffect(() => {
    const unsubscribe = onValue(
      ref(db, 'devices/TAG_SM001'),
      (snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.val()

          setPresence(data.presence || 0)
          setPowerState(data.relay === 1)
          setAutoMode(data.autoMode ?? true)

          setSensorData(data)

          setStatusMessage(data.relay ? "Power Active ⚡" : "Power Saving 💤")
        }
      }
    )

    return () => unsubscribe()
  }, [])

  // -------- RELAY CONTROL --------
  const toggleRelay = async () => {
    if (autoMode) {
      alert("Switch to MANUAL mode")
      return
    }

    const newState = powerState ? 0 : 1

    await update(ref(db, 'devices/TAG_SM001'), {
      relay: newState
    })
  }

  // -------- MODE CONTROL --------
  const toggleMode = async () => {
    await update(ref(db, 'devices/TAG_SM001'), {
      autoMode: !autoMode
    })
  }

  const normalizeRoomName = (tag) => {
    if (!tag) return 'Unknown'
    return tag.replace('TAG_Room_', '').replace('TAG_', '').trim()
  }

  useEffect(() => {
    if (!selectedRoomName) {
      setRoomEnergyHistory(null)
      return
    }

    const roomHourly = sensorData?.rooms?.[selectedRoomName]?.hourlyEnergy
      || sensorData?.rooms?.[`TAG_Room_${selectedRoomName}`]?.hourlyEnergy
      || sensorData?.roomEnergy?.[selectedRoomName]

    if (roomHourly) {
      setRoomEnergyHistory(roomHourly)
    }
  }, [selectedRoomName, sensorData])

  // -------- ROOM CLICK --------
  const handleRoomClick = (tagName, position) => {
    const label = normalizeRoomName(tagName)
    setSelectedRoomId(tagName)
    setSelectedRoomName(label)
    setTargetLocation(position)
    lastMovementTime.current = Date.now()

    // get room-specific energy if available
    const roomHourly = sensorData?.rooms?.[label]?.hourlyEnergy
      || sensorData?.rooms?.[tagName]?.hourlyEnergy
      || sensorData?.roomEnergy?.[label]
      || sensorData?.hourlyEnergy

    setRoomEnergyHistory(roomHourly || null)
  }

  const handleCloseSidebar = () => {
    setSelectedRoomId(null)
    setSelectedRoomName(null)
    setRoomEnergyHistory(null)
    setTargetLocation(null)
  }

  const roomLabel = selectedRoomName || 'None'
  const relayLabel = powerState ? 'ON' : 'OFF'

  const defaultHourlyEnergy = Array.from({ length: 24 }, (_, i) => {
    const base = (sensorData.energy ?? 10) / 24
    const variation = Math.sin((i / 24) * Math.PI * 2) * 0.5 + 0.5
    return {
      hour: i,
      value: Math.max(0, Number((base * (0.4 + variation)).toFixed(2)))
    }
  })

  const hourlyEnergy = roomEnergyHistory 
    || sensorData.hourlyEnergy 
    || roomList && roomList.length > 0 && roomList[0]?.hourlyEnergy
    || defaultHourlyEnergy

  const totalEnergy24h = hourlyEnergy.reduce((acc, point) => acc + point.value, 0).toFixed(2)
  const chartMax = Math.max(1, ...hourlyEnergy.map(p => p.value))

  const theme = isDarkMode ? {
    background: '#0b1120',
    text: '#e2e8f0',
    panel: '#111d32',
    panelBorder: '#20324a',
    sidebarBg: '#111a2b',
    sidebarBorder: '#1c283f',
    buttonBg: '#1f2937',
    buttonText: '#e2e8f0',
    buttonBorder: '#334155',
    shadow: '2px 0 20px rgba(0,0,0,0.35)'
  } : {
    background: '#f3f4f6',
    text: '#0f172a',
    panel: '#ffffff',
    panelBorder: '#cbd5e1',
    sidebarBg: '#ffffff',
    sidebarBorder: '#e2e8f0',
    buttonBg: '#f8fafc',
    buttonText: '#0f172a',
    buttonBorder: '#94a3b8',
    shadow: '2px 0 20px rgba(148,163,184,0.35)'
  }

  const containerStyle = {
    width: '100vw',
    height: '100vh',
    position: 'relative',
    fontFamily: 'Inter, Roboto, Arial, sans-serif',
    background: theme.background,
    color: theme.text
  }

  const sidebarStyle = {
    position: 'absolute',
    left: 0,
    top: 0,
    width: '320px',
    height: '100%',
    background: theme.sidebarBg,
    padding: '20px',
    zIndex: 200,
    boxShadow: theme.shadow,
    borderRight: `1px solid ${theme.sidebarBorder}`,
    overflowY: 'auto'
  }

  const buttonStyle = {
    width: '100%',
    borderRadius: '8px',
    padding: '10px',
    border: `1px solid ${theme.buttonBorder}`,
    fontWeight: 600,
    fontSize: '14px',
    background: theme.buttonBg,
    color: theme.buttonText
  }

  const cardStyle = {
    background: theme.panel,
    border: `1px solid ${theme.panelBorder}`,
    borderRadius: '10px',
    padding: '12px',
    marginBottom: '12px',
    color: theme.text
  }

  return (
    <div style={containerStyle}>

      <div style={{
        position: 'absolute',
        top: '10px',
        right: '10px',
        zIndex: 300,
        display: 'flex',
        gap: '10px'
      }}>
        <div style={{...cardStyle, minWidth: '220px'}}>
          <button
            onClick={() => setIsDarkMode(!isDarkMode)}
            style={{
              ...buttonStyle,
              width:'auto',
              padding:'6px 10px',
              marginBottom:'8px',
              background: isDarkMode ? '#64748b' : '#e2e8f0',
              color: isDarkMode ? '#f8fafc' : '#0f172a'
            }}
          >
            {isDarkMode ? 'Light mode' : 'Dark mode'}
          </button>
          <strong>Device</strong> {sensorDeviceName}
          <div>ID: <strong>{sensorDeviceId}</strong></div>
          <div>Room: <strong>{roomLabel}</strong></div>
          <div>Mode: <strong>{autoMode ? 'AUTO' : 'MANUAL'}</strong></div>
          <div>Relay: <strong>{relayLabel}</strong></div>
        </div>

        <div style={{...cardStyle, minWidth: '220px'}}>
          <strong>Status</strong>
          <div>{statusMessage}</div>
          <div>Last movement: {lastMovementTime.current ? new Date(lastMovementTime.current).toLocaleTimeString() : 'N/A'}</div>
        </div>

        <div style={{...cardStyle, minWidth: '360px', maxWidth: '420px'}}>
          <strong>24h Energy Usage</strong>
          <div style={{fontSize:'12px', marginBottom:'6px'}}>Total: <strong>{totalEnergy24h} kWh</strong></div>
          <div style={{display:'grid', gridTemplateColumns:'1fr 40px', gap:'8px', marginBottom:'8px'}}>
            <div style={{flex:'1 1 auto'}}>
              <svg viewBox="0 0 360 120" width="100%" height="120" style={{border:'1px solid #cbd5e1', borderRadius:'6px', background:'#fff'}}>
                <polyline
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth="2"
                  points={hourlyEnergy.map((point, i) => {
                    const x = (i / 23) * 340 + 10
                    const y = 100 - (point.value / chartMax) * 80 + 10
                    return `${x},${y}`
                  }).join(' ')}
                />
                {hourlyEnergy.map((point, i) => {
                  const x = (i / 23) * 340 + 10
                  const y = 100 - (point.value / chartMax) * 80 + 10
                  const selected = selectedHour === point.hour
                  return (
                    <g key={point.hour}>
                      <circle
                        cx={x}
                        cy={y}
                        r={selected ? 5 : 3}
                        fill={selected ? '#1d4ed8' : '#2563eb'}
                        cursor='pointer'
                        onClick={() => setSelectedHour(point.hour)}
                      />
                      <title>{`${point.hour}:00 — ${point.value} kWh`}</title>
                    </g>
                  )
                })}
                <line x1="10" y1="10" x2="10" y2="100" stroke="#e5e7eb" strokeWidth="1" />
                <line x1="10" y1="100" x2="350" y2="100" stroke="#e5e7eb" strokeWidth="1" />
              </svg>
            </div>
            <div style={{fontSize:'12px', lineHeight: '1.4'}}>
              <div><strong>Time →</strong></div>
              <div style={{marginTop:'4px'}}>0h</div>
              <div style={{marginTop:'75px'}}>24h</div>
            </div>
          </div>
          <div style={{fontSize:'12px'}}>
            Hour: <strong>{selectedHour !== null ? `${selectedHour}:00` : '—'}</strong> · Value: <strong>{selectedHour !== null ? `${hourlyEnergy.find(p => p.hour === selectedHour)?.value ?? '--'} kWh` : '--'}</strong>
          </div>
        </div>
      </div>

      {selectedRoomName && (
        <div style={sidebarStyle}>
          <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px'}}>
            <h2 style={{margin: 0}}>Room {roomLabel}</h2>
            <button onClick={handleCloseSidebar} style={{...buttonStyle, width: 'auto', padding: '8px 12px', background: '#e0e7ff', color: '#1d4ed8'}}>
              Close
            </button>
          </div>

          <div style={cardStyle}>
            <h4 style={{margin: '0 0 8px 0'}}>Presence</h4>
            <div style={{height: '18px', background: '#e8eaf5', borderRadius: '10px'}}>
              <div style={{width: presence ? '100%' : '8%', height: '100%', background: presence ? '#e11d48' : '#10b981', borderRadius: '10px', transition: 'width .3s ease'}} />
            </div>
            <small>{presence ? 'Occupied' : 'Empty'}</small>
          </div>

          <div style={cardStyle}>
            <h4 style={{margin: '0 0 8px 0'}}>Controls</h4>
            <button onClick={toggleMode} style={{...buttonStyle, background: '#2563eb', color: '#fff', marginBottom: '8px'}}>
              {autoMode ? 'AUTO (Sensor)' : 'MANUAL'}
            </button>
            <button
              onClick={toggleRelay}
              disabled={autoMode}
              style={{
                ...buttonStyle,
                background: autoMode ? '#94a3b8' : (powerState ? '#16a34a' : '#dc2626'),
                color: '#fff',
                cursor: autoMode ? 'not-allowed' : 'pointer'
              }}
            >
              {powerState ? 'ON' : 'OFF'}
            </button>
          </div>

          <div style={cardStyle}>
            <h4 style={{margin: '0 0 8px 0'}}>Room List</h4>
            {roomList.length === 0 ? (
              <div style={{color: '#6b7280'}}>Loading rooms...</div>
            ) : (
              <div style={{display: 'grid', gap: '6px'}}>
                {roomList.map(room => (
                  <button
                    key={room.id}
                    onClick={() => handleRoomClick(room.id, room.position)}
                    style={{
                      ...buttonStyle,
                      width: '100%',
                      padding: '8px',
                      fontSize: '13px',
                      textAlign: 'left',
                      background: selectedRoomId === room.id ? '#1d4ed8' : '#fff',
                      color: selectedRoomId === room.id ? '#fff' : '#111',
                      border: '1px solid #d1d5db'
                    }}
                  >
                    {room.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div style={cardStyle}>
            <h4 style={{margin: '0 0 8px 0'}}>Sensor Data</h4>
            <div>Voltage: <strong>{sensorData.voltage ?? '--'}</strong> V</div>
            <div>Current: <strong>{sensorData.current ?? '--'}</strong> A</div>
            <div>Power: <strong>{sensorData.power ?? '--'}</strong> W</div>
            <div>Energy: <strong>{sensorData.energy ?? '--'}</strong> kWh</div>
            <div>Temperature: <strong>{sensorData.temperature ?? '--'}</strong> °C</div>
            <div>Humidity: <strong>{sensorData.humidity ?? '--'}</strong> %</div>
          </div>
        </div>
      )}

      <Canvas camera={{ position: [15, 15, 15] }}>
        <Suspense fallback={<Html>Loading...</Html>}>

          <OrbitControls makeDefault />
          <Environment preset="city" />
          <ambientLight intensity={0.5} />

          <pointLight
            position={targetLocation || [0, 5, 0]}
            intensity={powerState ? 2 : 0.2}
            color={powerState ? 'yellow' : 'white'}
          />

          <CameraController targetPosition={targetLocation} />
          <BuildingModel onRoomSelect={handleRoomClick} onRoomsChange={setRoomList} />

        </Suspense>
      </Canvas>

    </div>
  )
}